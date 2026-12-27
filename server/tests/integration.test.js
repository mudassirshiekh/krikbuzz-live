// Runs against the dedicated test database. Its tables are wiped between suites.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCommentaryWorker } from '../src/ai/commentary.js';
import { createEngine } from '../src/engine/simulator.js';
import { seed } from '../src/seed.js';
import { createServices } from '../src/server.js';
import { settleOver } from '../src/services/predictions.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
const url = process.env.TEST_DATABASE_URL;

if (url && !new URL(url).pathname.includes('test')) {
  throw new Error('Refusing to run: the TEST_DATABASE_URL database name must contain "test"');
}

const config = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters-long',
  ai: { provider: 'none' },
  adminEmail: 'admin@test.local',
  adminPassword: 'admin-password-123',
};

// Approves everything, so chat tests do not depend on a real LLM.
const provider = { name: 'fake', available: true, complete: async () => '{"allowed":true,"category":"ok"}' };

describe.skipIf(!url)('integration', () => {
  let prisma;
  let services;
  let api;
  let port;

  async function reset() {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Ball","Innings","Prediction","ChatMessage","User","Match" RESTART IDENTITY CASCADE',
    );
    await seed(prisma, config);
  }

  const tick = async (outcome, times = 1) => {
    const balls = [];
    for (let i = 0; i < times; i += 1) balls.push((await services.engine.tick({ outcome })).ball);
    return balls;
  };

  async function signup(name, extra = {}) {
    const email = `${name}-${Math.round(Math.random() * 1e9)}@test.local`;
    const res = await request(services.app)
      .post('/api/auth/signup')
      .send({ email, password: 'password-123', name, ...extra });
    return { ...res.body, email, status: res.status };
  }
  const bearer = (user) => ({ Authorization: `Bearer ${user.token}` });
  const adminLogin = async () =>
    (await api.post('/api/auth/login').send({ email: config.adminEmail, password: config.adminPassword })).body;

  beforeAll(async () => {
    const cli = fileURLToPath(new URL('../scripts/prisma.js', import.meta.url));
    const migrated = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: url },
      encoding: 'utf8',
    });
    if (migrated.status !== 0) throw new Error(`Test database migration failed: ${migrated.stderr}`);

    prisma = new PrismaClient({ datasourceUrl: url });
    await reset();
    services = createServices({ prisma, config, provider });
    api = request(services.app);
    await new Promise((resolve) => services.server.listen(0, resolve));
    port = services.server.address().port;
  });

  afterAll(async () => {
    services?.hub.close();
    services?.server.close();
    await prisma?.$disconnect();
  });

  describe('authentication and roles', () => {
    it('serves health', async () => {
      const res = await api.get('/api/health');
      expect(res.body).toEqual({ status: 'ok' });
    });

    it('registers fans only, never exposing the password or its hash', async () => {
      const user = await signup('sneaky', { role: 'admin' });
      expect(user.status).toBe(201);
      expect(user.user.role).toBe('fan');
      expect(user.token).toBeTruthy();
      expect(JSON.stringify(user.user)).not.toMatch(/password/i);
      const stored = await prisma.user.findUnique({ where: { email: user.email } });
      expect(stored.role).toBe('FAN');
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    });

    it('validates input and handles duplicates and bad credentials', async () => {
      const user = await signup('dupe');
      expect((await api.post('/api/auth/signup').send({ email: user.email, password: 'password-123', name: 'x' })).status).toBe(409);
      expect((await api.post('/api/auth/signup').send({ email: 'nope', password: 'short', name: '' })).status).toBe(400);
      expect((await api.post('/api/auth/login').send({ email: user.email, password: 'wrong-password' })).status).toBe(401);
      const ok = await api.post('/api/auth/login').send({ email: user.email, password: 'password-123' });
      expect(ok.body).toMatchObject({ token: expect.any(String), user: { email: user.email } });
    });

    it('enforces tokens and roles on protected endpoints', async () => {
      const fan = await signup('fan');
      const admin = await adminLogin();
      expect((await api.post('/api/matches/demo/simulate')).status).toBe(401);
      expect((await api.post('/api/matches/demo/simulate').set({ Authorization: 'Bearer junk' })).status).toBe(401);
      expect((await api.post('/api/matches/demo/simulate').set(bearer(fan))).status).toBe(403);
      const res = await api.post('/api/matches/demo/simulate').set(bearer(admin)).send({ outcome: '4' });
      expect(res.status).toBe(201);
      expect(res.body.ball).toMatchObject({ type: 'ball', runsBat: 4 });
      const prediction = { innings: 1, over: 2, bucket: '0-5' };
      expect((await api.post('/api/matches/demo/predictions').send(prediction)).status).toBe(401);
      expect((await api.post('/api/matches/demo/predictions').set(bearer(admin)).send(prediction)).status).toBe(403);
    });
  });

  describe('engine, sequence and replay', () => {
    beforeAll(reset);

    it('keeps sequence numbers gap-free and increasing across innings and match restarts', async () => {
      // Ten wickets end an innings, so 30 deliveries cross two innings and one match.
      const balls = await tick('wicket', 30);
      expect(balls.map((b) => b.seq)).toEqual(balls.map((_, i) => i + 1));
      expect([...new Set(balls.map((b) => b.inningsNo))]).toEqual([1, 2, 3]);
      expect([...new Set(balls.map((b) => b.cycle))]).toEqual([1, 2]);
      expect(balls[10].target).toBe(1);
      expect(balls[19].result).toBe('Match tied'); // both sides all out for 0
    });

    it('never duplicates a sequence number when two engines write at once', async () => {
      const rival = createEngine({ prisma });
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => (i % 2 ? rival : services.engine).tick({ outcome: 'dot' })),
      );
      const seqs = results.map((r) => r.ball.seq).sort((a, b) => a - b);
      expect(seqs).toEqual(Array.from({ length: 10 }, (_, i) => 31 + i));
    });

    it('returns only deliveries after `since`, in order', async () => {
      const res = await api.get('/api/matches/demo/balls?since=35');
      expect(res.body.balls.map((b) => b.seq)).toEqual([36, 37, 38, 39, 40]);
      expect((await api.get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    });

    it('replays history then streams live balls, without gaps and within one second', async () => {
      const seqs = [];
      const latencies = [];
      const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=30`);
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type !== 'ball') return;
        seqs.push(message.seq);
        if (message.sentAt) latencies.push(Date.now() - message.sentAt);
      };
      await new Promise((resolve) => (ws.onopen = resolve));
      const committed = [];
      for (let i = 0; i < 8; i += 1) {
        const startedAt = Date.now();
        await services.engine.tick({ outcome: 'dot' });
        committed.push(Date.now() - startedAt);
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      ws.close();

      expect(seqs).toEqual(Array.from({ length: 18 }, (_, i) => 31 + i));
      expect(latencies.length).toBeGreaterThan(0);
      expect(Math.max(...latencies)).toBeLessThan(1000);
    });
  });

  describe('predictions', () => {
    let fans;
    const predict = (fan, over, bucket, innings = 1) =>
      api.post('/api/matches/demo/predictions').set(bearer(fan)).send({ innings, over, bucket });

    beforeAll(async () => {
      await reset();
      fans = [await signup('Asha'), await signup('Bala'), await signup('Chitra')];
    });

    it('accepts one prediction per user for the next unstarted over', async () => {
      expect((await predict(fans[0], 1, '0-5')).status).toBe(201);
      expect((await predict(fans[1], 1, '11+')).status).toBe(201);
      expect((await predict(fans[2], 1, '6-10')).status).toBe(201);
      const duplicate = await predict(fans[0], 1, '11+');
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.code).toBe('DUPLICATE');
      expect((await predict(fans[0], 2, '0-5')).body.code).toBe('NOT_OPEN');
    });

    it('locks at the first delivery and opens the following over', async () => {
      await tick('dot');
      const late = await predict(fans[0], 1, '0-5');
      expect(late.status).toBe(409);
      expect(late.body.code).toBe('LOCKED');
      expect((await predict(fans[0], 2, '6-10')).status).toBe(201);
    });

    it('settles exactly once: 10 exact, 3 adjacent, 0 otherwise', async () => {
      await tick('dot', 5);
      const points = async () =>
        (await api.get('/api/matches/demo/leaderboard')).body.leaderboard.map((r) => [r.name, r.points]);
      expect(await points()).toEqual([['Asha', 10], ['Chitra', 3], ['Bala', 0]]);
      const again = await prisma.$transaction((tx) => settleOver(tx, { matchId: 'demo', inningsNo: 1, over: 1 }));
      expect(again).toBe(0);
      expect(await points()).toEqual([['Asha', 10], ['Chitra', 3], ['Bala', 0]]);
    });

    it('voids an over that is never bowled because the innings ended', async () => {
      await tick('wicket', 6); // over 2 complete, six wickets down
      expect((await predict(fans[1], 3, '0-5')).status).toBe(201);
      await tick('wicket', 1); // over 3 starts
      expect((await predict(fans[1], 4, '0-5')).status).toBe(201);
      await tick('wicket', 3); // all out during over 3
      const rows = await prisma.prediction.findMany({ where: { over: { in: [3, 4] } }, orderBy: { over: 'asc' } });
      expect(rows.map((r) => [r.over, r.status, r.points])).toEqual([[3, 'SETTLED', 10], [4, 'VOID', 0]]);
      expect((await predict(fans[2], 1, '0-5', 2)).status).toBe(201);
    });
  });

  describe('chat', () => {
    let fan;
    const post = (user, text) => api.post('/api/matches/demo/chat').set(bearer(user)).send({ text });

    beforeAll(async () => {
      await reset();
      fan = await signup('Chatty');
    });

    it('allows five messages in ten seconds, then returns 429', async () => {
      const results = await Promise.all(Array.from({ length: 7 }, (_, i) => post(fan, `Great shot ${i}`)));
      expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 201, 429, 429]);
    });

    it('rejects abuse with 422 and keeps it out of history', async () => {
      const other = await signup('Rude');
      expect((await post(other, 'you are an idiot')).status).toBe(422);
      const history = await api.get('/api/matches/demo/chat');
      expect(history.body.messages).toHaveLength(5);
      expect((await post(other, '   ')).status).toBe(400);
    });
  });

  describe('AI features', () => {
    beforeAll(async () => {
      await reset();
      await tick('6', 3);
    });

    it('creates a commentary job for every delivery and stores grounded AI lines separately', async () => {
      expect(await prisma.ball.count({ where: { aiStatus: 'pending' } })).toBe(3);
      const published = [];
      const worker = createCommentaryWorker({
        prisma,
        publish: (_m, message) => published.push(message),
        provider: {
          available: true,
          complete: async ({ user }) =>
            JSON.stringify({ lines: JSON.parse(user).map((b) => ({ seq: b.seq, text: `${b.batter} goes big for 6!` })) }),
        },
      });
      expect(await worker.processBatch()).toBe(3);
      expect(published.map((p) => p.forSeq)).toEqual([1, 2, 3]);
      const { balls } = (await api.get('/api/matches/demo/balls')).body;
      expect(balls.every((b) => b.commentarySource === 'ai')).toBe(true);
    });

    it('keeps fallback commentary and the job when the provider is rate limited', async () => {
      await tick('dot');
      const limited = { available: true, complete: async () => Promise.reject(Object.assign(new Error('429'), { status: 429 })) };
      await createCommentaryWorker({ prisma, provider: limited, publish() {}, logger: { error() {} } }).processBatch();
      expect(await prisma.ball.findFirst({ where: { seq: 4 } })).toMatchObject({ aiStatus: 'pending', aiAttempts: 0 });
      const { balls } = (await api.get('/api/matches/demo/balls?since=3')).body;
      expect(balls[0].commentarySource).toBe('fallback');
    });

    it('summarises a completed innings with three highlights taken from stored data', async () => {
      expect((await api.get('/api/matches/demo/summary')).body).toEqual({ summary: null });
      await tick('wicket', 10);
      const { summary } = (await api.get('/api/matches/demo/summary')).body;
      expect(summary).toMatchObject({ innings: 1, source: 'stats' });
      expect(summary.highlights).toHaveLength(3);
      expect(summary.highlights[0]).toContain('top-scored with 18 runs');
    });

    it('answers without authentication, and rate limits the public endpoint', async () => {
      const ask = (question) => api.post('/api/matches/demo/ask').send({ question });
      const res = await ask('Who has hit the most sixes?');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ answer: expect.stringContaining('sixes') });
      expect((await ask('What is the weather?')).body.answer).toContain("can't answer");
      const statuses = [];
      for (let i = 0; i < 12; i += 1) statuses.push((await ask('What is the score?')).status);
      expect(statuses).toContain(429);
    });
  });
});
