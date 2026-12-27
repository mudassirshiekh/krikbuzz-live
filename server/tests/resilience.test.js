import { describe, expect, it, vi } from 'vitest';
import { nextCrease } from '../../shared/cricket.js';
import { moderate } from '../src/ai/moderation.js';
import { createResilientProvider } from '../src/ai/resilience.js';

vi.spyOn(console, 'error').mockImplementation(() => {});

const failure = (status, extra) => Object.assign(new Error(`status ${status}`), { status, ...extra });

function setup(...outcomes) {
  let clock = 1000;
  const complete = vi.fn(async () => {
    const next = outcomes.length > 1 ? outcomes.shift() : outcomes[0];
    if (next instanceof Error) throw next;
    return next;
  });
  const provider = createResilientProvider(
    { name: 'fake', available: true, complete },
    { now: () => clock, sleep: async (ms) => (clock += ms), random: () => 0.5, cooldownMs: 10_000 },
  );
  return { provider, complete, advance: (ms) => (clock += ms) };
}

const call = (provider, priority) => provider.complete({ system: '', user: '', timeoutMs: 5000, priority });

describe('AI provider resilience', () => {
  it('retries a 503 or timeout with backoff, but not a bad request', async () => {
    const flaky = setup(failure(503), 'ok');
    await expect(call(flaky.provider)).resolves.toBe('ok');
    expect(flaky.complete).toHaveBeenCalledTimes(2);

    const slow = setup(Object.assign(new Error('slow'), { name: 'TimeoutError' }), 'ok');
    await expect(call(slow.provider)).resolves.toBe('ok');

    const bad = setup(failure(400));
    await expect(call(bad.provider)).rejects.toThrow('400');
    expect(bad.complete).toHaveBeenCalledTimes(1);
  });

  it('opens the circuit after repeated failures and recovers after the cooldown', async () => {
    const { provider, complete, advance } = setup(...Array(6).fill(failure(503)), 'back');
    for (let i = 0; i < 3; i += 1) await expect(call(provider)).rejects.toThrow('503');
    expect(provider.state()).toBe('degraded');
    await expect(call(provider)).rejects.toMatchObject({ code: 'CIRCUIT_OPEN' });
    expect(complete).toHaveBeenCalledTimes(6); // two bounded attempts per call, then none

    advance(10_000);
    await expect(call(provider)).resolves.toBe('back');
    expect(provider.state()).toBe('ok');
  });

  it('stops immediately on 429, and lets user requests probe before background work', async () => {
    const { provider, complete, advance } = setup(failure(429, { retryAfterMs: 20_000 }), 'ok');
    await expect(call(provider)).rejects.toThrow('429');
    expect(complete).toHaveBeenCalledTimes(1);
    advance(20_000);
    await expect(call(provider, 'low')).rejects.toMatchObject({ code: 'CIRCUIT_OPEN' });
    await expect(call(provider, 'high')).resolves.toBe('ok');
  });

  it('defers background work while a user request is in flight', async () => {
    let release;
    const provider = createResilientProvider({
      available: true,
      complete: () => new Promise((resolve) => (release = resolve)),
    });
    const user = call(provider, 'high');
    await expect(call(provider, 'low')).rejects.toMatchObject({ code: 'BUSY' });
    release('done');
    await expect(user).resolves.toBe('done');
  });

  it('never approves an unverifiable message because the provider is down', async () => {
    const { provider } = setup(failure(503));
    for (let i = 0; i < 4; i += 1) {
      expect((await moderate('your whole family should be ashamed', provider)).decision).toBe('hold');
    }
  });
});

describe('strike after a delivery', () => {
  const ball = { striker: 'A', nonStriker: 'B', runsBat: 0, extras: 0, extraType: null, wicket: null, legal: true, legalBalls: 3 };

  it('follows odd runs, the end of an over and wickets', () => {
    expect(nextCrease(ball)).toEqual(['A', 'B']);
    expect(nextCrease({ ...ball, runsBat: 1 })).toEqual(['B', 'A']);
    expect(nextCrease({ ...ball, legalBalls: 6 })).toEqual(['B', 'A']);
    expect(nextCrease({ ...ball, wicket: 'bowled', dismissed: 'A' })).toEqual([null, 'B']);
    expect(nextCrease({ ...ball, extras: 1, extraType: 'wide', legal: false, legalBalls: 6 })).toEqual(['A', 'B']);
  });
});
