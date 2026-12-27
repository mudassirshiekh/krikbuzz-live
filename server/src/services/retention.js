// Keeps the Ball table bounded on a server that simulates all day. The sequence
// counter lives on Match.lastSeq, so deleting old rows never resets or reuses one.
import { getLastSeq } from './matches.js';

// Far more than two innings, so the match being played is never touched.
export const MIN_BALL_RETENTION = 1000;

/** Deletes deliveries older than the newest `keep`. A `keep` of 0 disables it. */
export async function pruneBalls(prisma, matchId, keep) {
  if (!keep) return 0;
  const cutoff = (await getLastSeq(prisma, matchId)) - Math.max(keep, MIN_BALL_RETENTION);
  if (cutoff <= 0) return 0;
  const { count } = await prisma.ball.deleteMany({ where: { matchId, seq: { lte: cutoff } } });
  return count;
}
