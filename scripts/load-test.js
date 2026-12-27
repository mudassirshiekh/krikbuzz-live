// WebSocket load test against a running server.
//   node scripts/load-test.js [--url http://localhost:4000] [--clients 50] [--seconds 30] [--drop 10] [--outage 10]
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    clients: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '30' },
    drop: { type: 'string', default: '10' },
    outage: { type: 'string', default: '10' },
  },
});
const base = values.url.replace(/\/$/, '');
const [count, seconds, drop, outage] = ['clients', 'seconds', 'drop', 'outage'].map((k) => Number(values[k]));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const lastSeq = async () => {
  const res = await fetch(`${base}/api/matches`);
  return (await res.json()).matches.find((m) => m.id === 'demo').lastSeq;
};

const publishLatency = []; // server publish -> client receive
const commitLatency = []; // ball record created -> client receive (includes the DB transaction)
const start = await lastSeq();

function createClient(id) {
  const client = { id, seqs: [], last: start, ws: null, errors: 0 };
  client.connect = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${client.last}`);
      client.ws = ws;
      ws.onopen = resolve;
      ws.onerror = () => {
        client.errors += 1;
        reject(new Error(`client ${id} failed to connect`));
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type !== 'ball') return;
        const now = Date.now();
        client.seqs.push(message.seq);
        client.last = Math.max(client.last, message.seq);
        if (message.sentAt) {
          publishLatency.push(now - message.sentAt);
          commitLatency.push(now - Date.parse(message.createdAt));
        }
      };
    });
  return client;
}

const clients = Array.from({ length: count }, (_, i) => createClient(i + 1));
await Promise.all(clients.map((c) => c.connect()));
console.log(`${count} clients connected at seq ${start}; streaming for ${seconds}s`);
await sleep(seconds * 1000);

const dropped = clients.slice(0, drop);
dropped.forEach((c) => c.ws.close());
const droppedAt = await lastSeq();
console.log(`disconnected ${drop} clients for ${outage}s`);
await sleep(outage * 1000);
const missed = (await lastSeq()) - droppedAt;
await Promise.all(dropped.map((c) => c.connect()));
console.log(`reconnected with since=<last seq>; about ${missed} deliveries were committed while away`);
await sleep(10_000);

const target = await lastSeq();
for (let i = 0; i < 50 && clients.some((c) => c.last < target); i += 1) await sleep(100);
clients.forEach((c) => c.ws.close());

const failures = clients.flatMap((c) => {
  const contiguous = c.seqs.every((seq, i) => seq === start + 1 + i);
  if (contiguous && c.last >= target) return [];
  return [{ client: c.id, received: c.seqs.length, last: c.last, contiguous }];
});

const stats = (samples) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? null;
  return { samples: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: sorted.at(-1) ?? null };
};

const result = {
  ranAt: new Date().toISOString(),
  url: base,
  clients: count,
  deliveries: target - start,
  reconnectedClients: drop,
  missedWhileDisconnected: missed,
  clientsWithGapsDuplicatesOrMissing: failures.length,
  publishLatencyMs: stats(publishLatency),
  recordToReceiveLatencyMs: stats(commitLatency),
};
const passed =
  failures.length === 0 && result.deliveries > 0 && missed > 0 && result.recordToReceiveLatencyMs.max < 1000;

console.log(JSON.stringify(result, null, 2));
if (failures.length) console.log(failures.slice(0, 10));
console.log(passed ? 'PASS' : 'FAIL');
writeFileSync('load-test-results.json', JSON.stringify({ ...result, passed }, null, 2));
process.exit(passed ? 0 : 1);
