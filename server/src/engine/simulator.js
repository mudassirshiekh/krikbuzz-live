import { applyDelivery, matchResult, newInningsState, replayInnings } from '../../../shared/cricket.js';
import { settleOver, voidUnstartedOvers } from '../services/predictions.js';
import { bowlersOf, inningsSetup, TEAMS } from './teams.js';
import { generateDelivery } from './generate.js';
import { templateCommentary } from './commentary.js';

export async function ensureMatch(prisma, matchId = 'demo') {
  await prisma.match.upsert({ where: { id: matchId }, create: { id: matchId }, update: {} });
}

export function createEngine({ prisma, matchId = 'demo', rng = Math.random, onBall = () => {} }) {
  let chain = Promise.resolve();

  async function step(tx, outcome) {
    // The row lock serialises writers: one delivery at a time, gap-free sequence numbers.
    const [match] = await tx.$queryRaw`SELECT * FROM "Match" WHERE "id" = ${matchId} FOR UPDATE`;
    let { inningsNo } = match;
    let innings;

    if (inningsNo === 0 || match.inningsComplete) {
      const previous = inningsNo
        ? await tx.innings.findUnique({ where: { matchId_inningsNo: { matchId, inningsNo } } })
        : null;
      inningsNo += 1;
      const setup = inningsSetup(inningsNo);
      innings = await tx.innings.create({
        data: {
          matchId,
          inningsNo,
          cycle: setup.cycle,
          battingTeam: setup.batting.name,
          bowlingTeam: setup.bowling.name,
          target: setup.half === 2 && previous ? previous.finalScore + 1 : null,
        },
      });
    } else {
      innings = await tx.innings.findUnique({ where: { matchId_inningsNo: { matchId, inningsNo } } });
    }

    const batting = TEAMS.find((t) => t.name === innings.battingTeam);
    const bowling = TEAMS.find((t) => t.name === innings.bowlingTeam);
    const history = await tx.ball.findMany({ where: { matchId, inningsNo }, orderBy: { seq: 'asc' } });
    const state = replayInnings(
      newInningsState({ battingPlayers: batting.players, bowlers: bowlersOf(bowling), target: innings.target }),
      history,
    );
    const { facts } = applyDelivery(state, generateDelivery(rng, outcome));

    const chasing = innings.target !== null;
    const result =
      chasing && facts.inningsComplete
        ? matchResult({ ...innings, score: facts.score, wickets: facts.wickets })
        : null;

    const ball = await tx.ball.create({
      data: {
        ...facts,
        matchId,
        seq: match.lastSeq + 1,
        cycle: innings.cycle,
        inningsNo,
        battingTeam: innings.battingTeam,
        bowlingTeam: innings.bowlingTeam,
        target: innings.target,
        result,
        commentary: templateCommentary(facts),
      },
    });

    let settled = 0;
    if (facts.inningsComplete || (facts.legal && facts.ballInOver === 6)) {
      settled += await settleOver(tx, { matchId, inningsNo, over: facts.over });
    }
    if (facts.inningsComplete) {
      settled += await voidUnstartedOvers(tx, { matchId, inningsNo, lastOver: facts.over });
      await tx.innings.update({
        where: { matchId_inningsNo: { matchId, inningsNo } },
        data: { completed: true, finalScore: facts.score },
      });
    }

    await tx.match.update({
      where: { id: matchId },
      data: { lastSeq: ball.seq, inningsNo, startedOver: facts.over, inningsComplete: facts.inningsComplete },
    });
    return { ball, settled };
  }

  /** Commits one delivery, then announces it. Calls are queued so publish order equals seq order. */
  function tick({ outcome } = {}) {
    const run = chain.then(async () => {
      const result = await prisma.$transaction((tx) => step(tx, outcome), { maxWait: 5000, timeout: 10000 });
      onBall(result.ball, { settled: result.settled });
      return result;
    });
    chain = run.catch(() => {});
    return run;
  }

  return { tick, matchId };
}

/** Drift-corrected delivery timer. */
export function startClock(engine, { tickMs, logger = console }) {
  let stopped = false;
  let timer;
  let next = Date.now() + tickMs;

  const run = async () => {
    try {
      await engine.tick();
    } catch (error) {
      logger.error('Simulator tick failed:', error.message);
    }
    if (stopped) return;
    next = Math.max(next + tickMs, Date.now() + 100);
    timer = setTimeout(run, next - Date.now());
  };
  timer = setTimeout(run, tickMs);

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
