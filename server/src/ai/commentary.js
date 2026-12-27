// Works through the durable commentary jobs (Ball.aiStatus) in batches. It never
// sits on the delivery path: balls are already broadcast when a job is picked up.
import { commentaryIsGrounded } from './guard.js';
import { parseJson } from './provider.js';
import { wasSkipped } from './resilience.js';

const SYSTEM = `You are a lively cricket commentator. For every delivery in the JSON input write one line of at most 18 words.
Roles matter. The bowler only bowls. The batter faces the ball, and only the batter hits, scores or takes runs: never write that the bowler hit or scored, or that the ball went to the bowler. Never say who caught, stumped or ran out a batter.
Vary the wording and energy between lines and do not always start with a name. Use only the facts of that delivery. Write quantities as digits (1, not one). Say "bowls" for a delivery and use "bowled" only when the wicket is bowled. Do not invent shot types, fielders, field positions or statistics.
Reply with JSON only: {"lines":[{"seq":<number>,"text":"<line>"}]}`;

const MAX_ATTEMPTS = 3;
// The queue is bounded: a line that arrives too late is no longer worth generating.
const MAX_AGE_MS = 10 * 60_000;

export function createCommentaryWorker({
  prisma,
  provider,
  publish,
  rpm = 6,
  batchSize = 32,
  maxQueue = 240,
  minIntervalMs = 0,
  hasViewers = () => true,
  now = Date.now,
  logger = console,
}) {
  // A fractional rpm is valid (0.2 is one call in five minutes); 0 switches calls off.
  const interval = rpm > 0 ? Math.max(60000 / rpm, minIntervalMs) : Infinity;
  const pollMs = Math.min(interval, 10_000);
  let lastCallAt = -Infinity;
  let timer;
  let stopped = true;
  let backoff = 0;

  async function expireStale() {
    const [overflow] = await prisma.ball.findMany({
      where: { aiStatus: 'pending' },
      orderBy: { id: 'desc' },
      skip: maxQueue,
      take: 1,
      select: { id: true },
    });
    const stale = [{ createdAt: { lt: new Date(Date.now() - MAX_AGE_MS) } }];
    if (overflow) stale.push({ id: { lte: overflow.id } });
    await prisma.ball.updateMany({ where: { aiStatus: 'pending', OR: stale }, data: { aiStatus: 'expired' } });
  }

  async function processBatch() {
    if (!provider.available) {
      await prisma.ball.updateMany({ where: { aiStatus: 'pending' }, data: { aiStatus: 'unavailable' } });
      return 0;
    }
    await expireStale();
    // Newest first, so viewers get AI lines for what they are watching.
    const jobs = (
      await prisma.ball.findMany({ where: { aiStatus: 'pending' }, orderBy: { id: 'desc' }, take: batchSize })
    ).reverse();
    if (!jobs.length) return 0;

    const input = jobs.map((b) => ({
      seq: b.seq,
      bowler: b.bowler,
      batter: b.striker,
      runsOffBat: b.runsBat,
      extras: b.extras,
      extraType: b.extraType,
      wicket: b.wicket,
      dismissed: b.dismissed,
    }));

    let lines;
    try {
      const reply = parseJson(
        await provider.complete({
          system: SYSTEM,
          user: JSON.stringify(input),
          json: true,
          timeoutMs: 12_000,
          maxTokens: 2500,
          priority: 'low',
          kind: 'commentary',
        }),
      );
      lastCallAt = now();
      lines = new Map(reply.lines.map((l) => [Number(l.seq), String(l.text).trim()]));
      backoff = 0;
    } catch (error) {
      if (wasSkipped(error)) return 0; // circuit open, yielding or no budget: the jobs stay queued
      lastCallAt = now();
      backoff = Math.min(backoff ? backoff * 2 : 30_000, 5 * 60000);
      logger.error(`AI commentary: ${error.message}`);
      // Rate limits are not the job's fault: leave it pending without using an attempt.
      if (error.status !== 429) {
        const ids = jobs.map((j) => j.id);
        await prisma.ball.updateMany({ where: { id: { in: ids } }, data: { aiAttempts: { increment: 1 } } });
        await prisma.ball.updateMany({
          where: { id: { in: ids }, aiAttempts: { gte: MAX_ATTEMPTS } },
          data: { aiStatus: 'failed' },
        });
      }
      return 0;
    }

    let done = 0;
    for (const job of jobs) {
      const text = lines.get(job.seq);
      const grounded = commentaryIsGrounded(text, job);
      await prisma.ball.update({
        where: { id: job.id },
        data: grounded ? { aiStatus: 'done', aiCommentary: text } : { aiStatus: 'failed' },
      });
      if (grounded) {
        done += 1;
        publish(job.matchId, {
          type: 'commentary',
          matchId: job.matchId,
          forSeq: job.seq,
          commentary: text,
          commentarySource: 'ai',
        });
      }
    }
    return done;
  }

/** One scheduling step: the model is called only when someone is watching and a call is due. */
  async function tick() {
    if (!provider.available) return processBatch();
    const due = rpm > 0 && now() - lastCallAt >= Math.max(interval, backoff);
    if (due && hasViewers()) return processBatch();
    await expireStale();
    return 0;
  }

  function schedule() {
    timer = setTimeout(async () => {
      try {
        await tick();
      } catch (error) {
        logger.error(`AI commentary worker: ${error.message}`);
      }
      if (!stopped) schedule();
    }, pollMs);
  }

  return {
    processBatch,
    tick,
    start() {
      stopped = false;
      schedule();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
