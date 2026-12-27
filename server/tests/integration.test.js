// Runs against the dedicated test database. Its tables are wiped between suites.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBudget } from '../src/ai/budget.js';
import { createCommentaryWorker } from '../src/ai/commentary.js';
import { createEngine } from '../src/engine/simulator.js';
import { seed } from '../src/seed.js';
import { createServices } from '../src/server.js';
import { createGoogleVerifier } from '../src/services/google.js';
import { settleOver } from '../src/services/predictions.js';
import { MIN_BALL_RETENTION, pruneBalls } from '../src/services/retention.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
const url = process.env.TEST_DATABASE_URL;

if (url && !new URL(url).pathname.includes('test')) {
  throw new Error('Refusing to run: the TEST_DATABASE_URL database name must contain "test"');
}

const database = (value) => {
  const { hostname, port, pathname } = new URL(value);
  return `${hostname}:${port || 5432}${pathname}`;
};
if (url && process.env.DATABASE_URL && database(url) === database(process.env.DATABASE_URL)) {
  throw new Error('Refusing to run: TEST_DATABASE_URL points at the application database');
}

// The real Google library verifies these tokens; only its public certificate is replaced.
const keys = () =>
  generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
const googleKeys = keys();
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const oauth = new OAuth2Client();
oauth.getFederatedSignonCertsAsync = async () => ({ certs: { test: googleKeys.publicKey } });
const googleVerifier = createGoogleVerifier({ clientId: CLIENT_ID, client: oauth });

const config = {
  googleClientId: CLIENT_ID,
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
      'TRUNCATE "Ball","Innings","Prediction","ChatMessage","User","Match","AiRequest" RESTART IDENTITY CASCADE',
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
    services = createServices({ prisma, config, provider, googleVerifier });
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

    it('seeds a shared evaluator login that is only ever a fan', async () => {
      const demo = { demoEmail: 'evaluator@test.local', demoPassword: 'demo-password-1' };
      await seed(prisma, { ...config, ...demo });
      await seed(prisma, { ...config, ...demo }); // safe to run on every start
      const res = await api.post('/api/auth/login').send({ email: demo.demoEmail, password: demo.demoPassword });
      expect(res.body.user.role).toBe('fan');
      expect((await api.post('/api/matches/demo/simulate').set(bearer(res.body))).status).toBe(403);
      const asAdmin = { ...config, ...demo, demoEmail: config.adminEmail };
      await expect(seed(prisma, asAdmin)).rejects.toThrow('must not be an admin');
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

  describe('Google sign-in', () => {
    beforeAll(reset);

    /** A browser: keeps the nonce cookie between the config request and the sign-in. */
    async function browser() {
      const agent = request.agent(services.app);
      const { nonce } = (await agent.get('/api/auth/google/config')).body;
      return { agent, nonce };
    }
    const idToken = (claims, key = googleKeys.privateKey) => {
      const now = Math.floor(Date.now() / 1000);
      const payload = { iss: 'https://accounts.google.com', aud: CLIENT_ID, email_verified: true, iat: now, exp: now + 600, ...claims };
      return jwt.sign(payload, key, { algorithm: 'RS256', keyid: 'test' });
    };
    const signIn = async (claims, extra = {}, key) => {
      const { agent, nonce } = await browser();
      return agent.post('/api/auth/google').send({ credential: idToken({ nonce, ...claims }, key), ...extra });
    };
    const person = (n) => ({ sub: `sub-${n}`, email: `g${n}@test.local`, name: `Google ${n}` });

    it('creates a fan on first sign-in, ignoring role claims, then reuses the account', async () => {
      const first = await signIn({ ...person(1), role: 'admin' });
      expect(first.status).toBe(201);
      expect(first.body).toEqual({ token: expect.any(String), user: { id: expect.any(String), email: 'g1@test.local', name: 'Google 1', role: 'fan' } });
      const again = await signIn(person(1));
      expect(again.status).toBe(200);
      expect(again.body.user.id).toBe(first.body.user.id);
      expect((await api.get('/api/auth/me').set(bearer(first.body))).status).toBe(200);
      expect((await api.post('/api/matches/demo/simulate').set(bearer(first.body))).status).toBe(403);
      const stored = await prisma.user.findUnique({ where: { googleSub: 'sub-1' } });
      expect(stored).toMatchObject({ role: 'FAN', passwordHash: null });
    });

    it('never allows a password login to a Google-only account', async () => {
      for (const password of ['timing-equaliser', 'password-123']) {
        expect((await api.post('/api/auth/login').send({ email: 'g1@test.local', password })).status).toBe(401);
      }
    });

    it('rejects forged, expired, foreign and unverified tokens', async () => {
      const past = Math.floor(Date.now() / 1000) - 7200;
      const bad = [
        [{ aud: 'someone-else.apps.googleusercontent.com' }],
        [{ iss: 'https://evil.example' }],
        [{ iat: past, exp: past + 600 }],
        [{ email_verified: false }],
        [{}, keys().privateKey],
      ];
      for (const [claims, key] of bad) {
        expect((await signIn({ ...person(2), ...claims }, {}, key)).status).toBe(401);
      }
      expect((await api.post('/api/auth/google').send({ credential: 'x'.repeat(40) })).status).toBe(401);
      expect(await prisma.user.count({ where: { email: 'g2@test.local' } })).toBe(0);
    });

    it('requires the matching one-time nonce cookie', async () => {
      const { agent, nonce } = await browser();
      const credential = idToken({ ...person(3), nonce });
      expect((await api.post('/api/auth/google').send({ credential })).body.code).toBe('GOOGLE_NONCE');
      expect((await signIn({ ...person(3), nonce: 'attacker-nonce' })).body.code).toBe('GOOGLE_NONCE');
      expect((await agent.post('/api/auth/google').send({ credential })).status).toBe(201);
      const replay = await api.post('/api/auth/google').set('Cookie', `g_nonce=${nonce}`).send({ credential });
      expect(replay.body.code).toBe('GOOGLE_NONCE');
    });

    it('links an existing email account only after its password is verified', async () => {
      const fan = await signup('linker');
      const claims = { sub: 'sub-link', email: fan.email, name: 'Someone' };
      const unproven = await signIn(claims);
      expect([unproven.status, unproven.body.code]).toEqual([409, 'ACCOUNT_EXISTS']);
      expect((await signIn(claims, { password: 'wrong-password' })).status).toBe(401);
      expect((await prisma.user.findUnique({ where: { email: fan.email } })).googleSub).toBeNull();

      const linked = await signIn(claims, { password: 'password-123' });
      expect(linked.body.user.id).toBe(fan.user.id);
      expect((await signIn(claims)).status).toBe(200);
      expect((await api.post('/api/auth/login').send({ email: fan.email, password: 'password-123' })).status).toBe(200);
    });

    it('never links or signs in an admin account', async () => {
      const res = await signIn({ sub: 'sub-admin', email: config.adminEmail }, { password: config.adminPassword });
      expect(res.status).toBe(403);
      expect((await prisma.user.findUnique({ where: { email: config.adminEmail } })).googleSub).toBeNull();
    });

    it('is switched off without a client ID, leaving email sign-up working', async () => {
      const plain = createServices({ prisma, config: { ...config, googleClientId: undefined }, provider });
      const client = request(plain.app);
      expect((await client.get('/api/auth/google/config')).body).toEqual({ enabled: false });
      expect((await client.post('/api/auth/google').send({ credential: 'x'.repeat(40) })).status).toBe(503);
      const created = await client.post('/api/auth/signup').send({ email: 'plain@test.local', password: 'password-123', name: 'Plain' });
      expect(created.status).toBe(201);
      plain.hub.close();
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

  describe('ball retention', () => {
    it('drops only the oldest deliveries and never reuses a sequence number', async () => {
      await reset();
      const [first] = await tick('dot');
      const template = await prisma.ball.findFirst({ where: { seq: first.seq } });
      const last = first.seq + MIN_BALL_RETENTION + 5;
      await prisma.ball.createMany({
        data: Array.from({ length: last - first.seq }, (_, i) => ({ ...template, id: undefined, inningsNo: 0, seq: first.seq + 1 + i })),
      });
      await prisma.match.update({ where: { id: 'demo' }, data: { lastSeq: last } });

      expect(await pruneBalls(prisma, 'demo', 0)).toBe(0);
      expect(await pruneBalls(prisma, 'demo', 1)).toBe(last - MIN_BALL_RETENTION); // floor applies
      const { balls } = (await api.get('/api/matches/demo/balls?since=0')).body;
      expect(balls).toHaveLength(MIN_BALL_RETENTION);
      expect(balls.at(-1).seq).toBe(last);
      expect((await tick('dot'))[0].seq).toBe(last + 1);
      await reset();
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

    it('calls the model for commentary only when someone is watching and a call is due', async () => {
      await tick('dot');
      let clock = 0;
      let viewers = 0;
      let calls = 0;
      const worker = createCommentaryWorker({
        prisma,
        publish() {},
        rpm: 0.2, // fractional: one call in five minutes
        now: () => clock,
        hasViewers: () => viewers > 0,
        provider: { available: true, complete: async () => ((calls += 1), '{"lines":[]}') },
      });
      await worker.tick();
      expect(calls).toBe(0); // nobody watching
      viewers = 1;
      await worker.tick();
      expect(calls).toBe(1);
      await tick('dot');
      clock += 299_000;
      await worker.tick();
      expect(calls).toBe(1); // not due yet
      clock += 1_000;
      await worker.tick();
      expect(calls).toBe(2);
    });

    it('remembers requests already sent after a restart', async () => {
      const limits = { total: 3, commentary: 1 };
      const first = createBudget({ prisma, limits });
      await first.load();
      expect(await first.take('commentary')).toBe(true);
      const restarted = createBudget({ prisma, limits });
      await restarted.load();
      expect(await restarted.take('commentary')).toBe(false);
      expect(await restarted.take('ask')).toBe(true);
    });
  });
});
