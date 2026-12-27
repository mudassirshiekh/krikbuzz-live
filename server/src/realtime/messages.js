import { oversText } from '../../../shared/cricket.js';

/** Public shape of a delivery, used by both REST and WebSocket. */
export function ballMessage(row) {
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.inningsNo,
    over: row.over,
    ballInOver: row.ballInOver,
    legal: row.legal,
    striker: row.striker,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    runsBat: row.runsBat,
    extras: row.extras,
    extraType: row.extraType,
    runs: row.runsBat + row.extras,
    wicket: row.wicket,
    dismissed: row.dismissed,
    freeHit: row.freeHit,
    score: row.score,
    wickets: row.wickets,
    legalBalls: row.legalBalls,
    overs: oversText(row.legalBalls),
    battingTeam: row.battingTeam,
    bowlingTeam: row.bowlingTeam,
    target: row.target,
    inningsComplete: row.inningsComplete,
    result: row.result,
    commentary: row.aiCommentary ?? row.commentary,
    commentarySource: row.aiCommentary ? 'ai' : 'fallback',
    createdAt: row.createdAt,
  };
}
