import { afterAll, describe, expect, it } from 'vitest';
import { createHub } from '../src/realtime/hub.js';

const ball = (seq) => ({ type: 'ball', seq });

function fakeSocket() {
  const sent = [];
  return { readyState: 1, bufferedAmount: 0, sent, on() {}, close() {}, ping() {}, terminate() {}, send: (d) => sent.push(JSON.parse(d)) };
}

describe('replay to live transition', () => {
  const store = [ball(1), ball(2), ball(3)];
  let releaseQuery;
  const hub = createHub({
    getLastSeq: async () => 3,
    fetchBalls: async (_m, since) => {
      const snapshot = store.filter((b) => b.seq > since);
      await new Promise((resolve) => {
        releaseQuery = resolve;
      });
      return snapshot;
    },
  });
  afterAll(() => hub.close());

  it('delivers balls committed during replay exactly once and in order', async () => {
    const ws = fakeSocket();
    const done = hub.subscribe(ws, 'demo', 1);
    await new Promise((resolve) => setImmediate(resolve));

    // Committed while the history query is in flight: one overlaps it, one does not.
    hub.publish('demo', ball(3));
    hub.publish('demo', ball(4));
    hub.publish('other-match', ball(99));
    expect(ws.sent).toHaveLength(0);

    releaseQuery();
    await done;
    hub.publish('demo', ball(4));
    hub.publish('demo', ball(5));

    expect(ws.sent.filter((m) => m.type === 'ball').map((m) => m.seq)).toEqual([2, 3, 4, 5]);
  });
});
