import { BUCKETS, bucketFor, predictionWindow, scorePrediction } from '../../../shared/cricket.js';
import { HttpError } from '../lib/http.js';

export async function getPredictionWindow(db, matchId) {
  const match = await db.match.findUnique({ where: { id: matchId } });
  return match && predictionWindow(match);
}

export async function placePrediction(prisma, { userId, matchId, innings, over, bucket }) {
  try {
    return await prisma.$transaction(async (tx) => {
      // FOR SHARE conflicts with the engine's FOR UPDATE: a prediction either commits
      // before the over's first delivery, or sees that the over has already started.
      const [match] = await tx.$queryRaw`SELECT * FROM "Match" WHERE "id" = ${matchId} FOR SHARE`;
      if (!match) throw new HttpError(404, 'Match not found', 'NOT_FOUND');

      const open = predictionWindow(match);
      if (innings !== open.innings || over !== open.over) {
        const past = innings < open.innings || (innings === open.innings && over < open.over);
        const message = past
          ? 'Predictions for that over are locked'
          : `That over is not open yet. Open now: innings ${open.innings}, over ${open.over}`;
        throw new HttpError(409, message, past ? 'LOCKED' : 'NOT_OPEN');
      }

      return tx.prediction.create({ data: { userId, matchId, inningsNo: innings, over, bucket } });
    });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'You already predicted this over', 'DUPLICATE');
    throw error;
  }
}

/**
 * Settles one over. Must run inside the delivery transaction. Only PENDING rows are
 * updated, so settling twice cannot award points twice.
 */
export async function settleOver(tx, { matchId, inningsNo, over }) {
  const totals = await tx.ball.aggregate({
    where: { matchId, inningsNo, over },
    _sum: { runsBat: true, extras: true },
  });
  const actualRuns = (totals._sum.runsBat ?? 0) + (totals._sum.extras ?? 0);
  const actual = bucketFor(actualRuns);
  let settled = 0;

  for (const bucket of BUCKETS) {
    const { count } = await tx.prediction.updateMany({
      where: { matchId, inningsNo, over, bucket, status: 'PENDING' },
      data: { status: 'SETTLED', points: scorePrediction(bucket, actual), actualRuns, settledAt: new Date() },
    });
    settled += count;
  }
  return settled;
}

/** Voids predictions for overs that will never be bowled because the innings ended. */
export async function voidUnstartedOvers(tx, { matchId, inningsNo, lastOver }) {
  const { count } = await tx.prediction.updateMany({
    where: { matchId, inningsNo, over: { gt: lastOver }, status: 'PENDING' },
    data: { status: 'VOID', points: 0, settledAt: new Date() },
  });
  return count;
}

export async function getLeaderboard(db, matchId, limit = 20) {
  const rows = await db.$queryRaw`
    SELECT u."id" AS "userId", u."name",
           COALESCE(SUM(p."points"), 0)::int AS "points",
           COUNT(*) FILTER (WHERE p."points" = 10)::int AS "correct",
           COUNT(*)::int AS "played"
    FROM "Prediction" p JOIN "User" u ON u."id" = p."userId"
    WHERE p."matchId" = ${matchId} AND p."status" = 'SETTLED'
    GROUP BY u."id", u."name"
    ORDER BY "points" DESC, "correct" DESC, u."name" ASC
    LIMIT ${limit}`;
  return rows.map((row, i) => ({ rank: i + 1, ...row }));
}
