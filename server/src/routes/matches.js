import { Router } from 'express';
import { z } from 'zod';
import { BUCKETS } from '../../../shared/cricket.js';
import { askMatch } from '../ai/ask.js';
import { createSummariser } from '../ai/summary.js';
import { OUTCOME_NAMES } from '../engine/generate.js';
import { HttpError, parse, rateLimit } from '../lib/http.js';
import { ballMessage } from '../realtime/messages.js';
import { currentCycleRows, fetchBalls, matchSummary } from '../services/matches.js';
import { getLeaderboard, placePrediction } from '../services/predictions.js';
import { postMessage, recentMessages } from '../services/chat.js';

const BALL_PAGE = 5000;

const sinceSchema = z.object({ since: z.coerce.number().int().min(0).default(0) });
const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1),
  over: z.coerce.number().int().min(1).max(20),
  bucket: z.enum(BUCKETS),
});
const chatSchema = z.object({ text: z.string().trim().min(1).max(280) });
const askSchema = z.object({ question: z.string().trim().min(2).max(200) });
const simulateSchema = z.object({
  outcome: z.enum(OUTCOME_NAMES).optional(),
  count: z.number().int().min(1).max(12).default(1),
});

export function matchRoutes({ prisma, hub, engine, provider, auth, tickMs }) {
  const router = Router();
  const summarise = createSummariser(provider);

  const findMatch = async (id) => {
    const match = await prisma.match.findUnique({ where: { id } });
    if (!match) throw new HttpError(404, 'Match not found', 'NOT_FOUND');
    return match;
  };
  const latestBall = (matchId) => prisma.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } });

  router.get('/', async (_req, res) => {
    const matches = await prisma.match.findMany();
    res.json({ matches: await Promise.all(matches.map(async (m) => matchSummary(m, await latestBall(m.id)))) });
  });

  // Snapshot used by the web client: all deliveries of the current match cycle.
  router.get('/:id', async (req, res) => {
    const match = await findMatch(req.params.id);
    const rows = await currentCycleRows(prisma, match.id);
    res.json({ match: matchSummary(match, rows.at(-1)), balls: rows.map(ballMessage), timing: { tickMs } });
  });

  router.get('/:id/balls', async (req, res) => {
    const { since } = parse(sinceSchema, req.query);
    await findMatch(req.params.id);
    res.json({ balls: await fetchBalls(prisma, req.params.id, since, BALL_PAGE) });
  });

  // Latest completed innings, or null before the first one ends.
  router.get('/:id/summary', rateLimit({ max: 30, windowMs: 60_000 }), async (req, res) => {
    await findMatch(req.params.id);
    const end = await prisma.ball.findFirst({
      where: { matchId: req.params.id, inningsComplete: true },
      orderBy: { seq: 'desc' },
    });
    if (!end) return res.json({ summary: null });
    const balls = await prisma.ball.findMany({
      where: { matchId: req.params.id, inningsNo: end.inningsNo },
      orderBy: { seq: 'asc' },
    });
    res.json({ summary: await summarise(balls) });
  });

  router.get('/:id/leaderboard', async (req, res) => {
    await findMatch(req.params.id);
    res.json({ leaderboard: await getLeaderboard(prisma, req.params.id) });
  });

  router.get('/:id/predictions/me', auth.requireAuth, async (req, res) => {
    const predictions = await prisma.prediction.findMany({
      where: { userId: req.user.id, matchId: req.params.id },
      orderBy: { id: 'desc' },
      take: 10,
      select: { inningsNo: true, over: true, bucket: true, status: true, points: true, actualRuns: true },
    });
    res.json({ predictions: predictions.map(({ inningsNo, ...p }) => ({ innings: inningsNo, ...p })) });
  });

  router.post('/:id/predictions', auth.requireRole('FAN'), async (req, res) => {
    const data = parse(predictionSchema, req.body);
    const { inningsNo, ...prediction } = await placePrediction(prisma, {
      ...data,
      userId: req.user.id,
      matchId: req.params.id,
    });
    res.status(201).json({ prediction: { innings: inningsNo, ...prediction } });
  });

  router.get('/:id/chat', async (req, res) => {
    await findMatch(req.params.id);
    res.json({ messages: await recentMessages(prisma, req.params.id) });
  });

  router.post('/:id/chat', auth.requireAuth, async (req, res) => {
    const { text } = parse(chatSchema, req.body);
    await findMatch(req.params.id);
    const outcome = await postMessage({ prisma, provider, hub }, { user: req.user, matchId: req.params.id, text });
    res.status(outcome.status).json(outcome.body);
  });

  // Public so it can be tried without an account; limited per client address.
  router.post('/:id/ask', rateLimit({ max: 12, windowMs: 60_000 }), async (req, res) => {
    const { question } = parse(askSchema, req.body);
    await findMatch(req.params.id);
    const balls = await currentCycleRows(prisma, req.params.id);
    res.json({ answer: await askMatch({ question, balls, provider }) });
  });

  router.post('/:id/simulate', auth.requireRole('ADMIN'), async (req, res) => {
    const { outcome, count } = parse(simulateSchema, req.body);
    if (req.params.id !== engine.matchId) throw new HttpError(404, 'Match not found', 'NOT_FOUND');
    const balls = [];
    for (let i = 0; i < count; i += 1) balls.push(ballMessage((await engine.tick({ outcome })).ball));
    res.status(201).json({ balls, ball: balls.at(-1) });
  });

  return router;
}
