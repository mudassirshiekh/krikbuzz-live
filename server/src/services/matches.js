import { predictionWindow } from '../../../shared/cricket.js';
import { ballMessage } from '../realtime/messages.js';

export async function getLastSeq(prisma, matchId) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
  return match ? match.lastSeq : null;
}

export async function fetchBalls(prisma, matchId, since, limit) {
  const rows = await prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take: limit,
  });
  return rows.map(ballMessage);
}

/** Every delivery of the match cycle currently being played. */
export async function currentCycleRows(prisma, matchId) {
  const last = await prisma.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } });
  if (!last) return [];
  return prisma.ball.findMany({ where: { matchId, cycle: last.cycle }, orderBy: { seq: 'asc' } });
}

export function matchSummary(match, last) {
  const window = predictionWindow(match);
  return {
    id: match.id,
    name: 'Krikbuzz Premier League (simulated)',
    status: 'live',
    lastSeq: match.lastSeq,
    cycle: last?.cycle ?? 1,
    innings: last?.inningsNo ?? 0,
    battingTeam: last?.battingTeam ?? null,
    bowlingTeam: last?.bowlingTeam ?? null,
    score: last?.score ?? 0,
    wickets: last?.wickets ?? 0,
    overs: last ? ballMessage(last).overs : '0.0',
    target: last?.target ?? null,
    result: last?.result ?? null,
    prediction: { ...window, status: 'open' },
  };
}
