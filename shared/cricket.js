// Pure cricket rules and statistics, shared by the server engine and the web client.

export const OVERS_PER_INNINGS = 20;
export const BALLS_PER_INNINGS = OVERS_PER_INNINGS * 6;
export const MAX_WICKETS = 10;
export const BUCKETS = ['0-5', '6-10', '11+'];

const BOWLER_WICKETS = new Set(['bowled', 'caught', 'lbw', 'stumped']);

export const bucketFor = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

export function scorePrediction(predicted, actual) {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

/** The one over that can currently be predicted: the next over that has not started. */
export function predictionWindow({ inningsNo, startedOver, inningsComplete }) {
  if (inningsNo === 0) return { innings: 1, over: 1 };
  if (inningsComplete || startedOver >= OVERS_PER_INNINGS) return { innings: inningsNo + 1, over: 1 };
  return { innings: inningsNo, over: startedOver + 1 };
}

export const oversText = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const runRate = (runs, legalBalls) => (legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0);

export function requiredRate(target, score, legalBalls) {
  const ballsLeft = BALLS_PER_INNINGS - legalBalls;
  if (!target || ballsLeft <= 0 || score >= target) return null;
  return Number((((target - score) * 6) / ballsLeft).toFixed(2));
}

export function newInningsState({ battingPlayers, bowlers, target = null }) {
  return {
    battingPlayers,
    bowlers,
    target,
    score: 0,
    wickets: 0,
    legalBalls: 0,
    striker: battingPlayers[0],
    nonStriker: battingPlayers[1],
    nextBatter: 2,
    freeHit: false,
    complete: false,
  };
}

/** Bowlers rotate every over: no consecutive overs and at most 4 of 20 each. */
export const currentBowler = (state) =>
  state.bowlers[Math.floor(state.legalBalls / 6) % state.bowlers.length];

/**
 * Applies one delivery ({ runsBat, extras, extraType, wicket }) to the innings state.
 * Returns the new state and the facts describing the delivery. Does not mutate input.
 */
export function applyDelivery(state, { runsBat = 0, extras = 0, extraType = null, wicket = null }) {
  if (state.complete) throw new Error('Innings is already complete');

  const legal = extraType !== 'wide' && extraType !== 'noball';
  // On a free hit only a run out can dismiss a batter.
  const out = wicket && !(state.freeHit && wicket !== 'runout') ? wicket : null;
  const over = Math.floor(state.legalBalls / 6) + 1;
  const legalBalls = state.legalBalls + (legal ? 1 : 0);
  const ballInOver = legalBalls - (over - 1) * 6;

  const next = {
    ...state,
    legalBalls,
    score: state.score + runsBat + extras,
    wickets: state.wickets + (out ? 1 : 0),
  };
  const facts = {
    over,
    ballInOver,
    legal,
    striker: state.striker,
    nonStriker: state.nonStriker,
    bowler: currentBowler(state),
    runsBat,
    extras,
    extraType,
    wicket: out,
    dismissed: out ? state.striker : null,
    freeHit: state.freeHit,
  };

  // Runs physically run by the batters decide who is on strike.
  const ran = extraType === 'wide' || extraType === 'noball' ? runsBat + extras - 1 : runsBat + extras;
  if (ran % 2 === 1) [next.striker, next.nonStriker] = [next.nonStriker, next.striker];

  if (out && next.wickets < MAX_WICKETS) {
    const incoming = next.battingPlayers[next.nextBatter];
    next.nextBatter += 1;
    if (next.striker === facts.dismissed) next.striker = incoming;
    else next.nonStriker = incoming;
  }

  if (legal && legalBalls % 6 === 0) [next.striker, next.nonStriker] = [next.nonStriker, next.striker];

  if (extraType === 'noball') next.freeHit = true;
  else if (legal) next.freeHit = false;

  next.complete =
    next.wickets >= MAX_WICKETS ||
    legalBalls >= BALLS_PER_INNINGS ||
    (next.target !== null && next.score >= next.target);

  Object.assign(facts, {
    score: next.score,
    wickets: next.wickets,
    legalBalls,
    inningsComplete: next.complete,
  });
  return { state: next, facts };
}

/** Rebuilds the innings state from its stored deliveries (used after a restart). */
export function replayInnings(initial, balls) {
  return balls.reduce((state, ball) => applyDelivery(state, ball).state, initial);
}

/** [striker, nonStriker] for the delivery after `ball`; null is a batter still to come in. */
export function nextCrease(ball) {
  let crease = [ball.striker, ball.nonStriker];
  const penalty = ball.extraType === 'wide' || ball.extraType === 'noball' ? 1 : 0;
  if ((ball.runsBat + ball.extras - penalty) % 2 === 1) crease.reverse();
  if (ball.wicket) crease = crease.map((name) => (name === ball.dismissed ? null : name));
  if (ball.legal && ball.legalBalls % 6 === 0) crease.reverse();
  return crease;
}

export function matchResult({ battingTeam, bowlingTeam, target, score, wickets }) {
  if (score >= target) {
    const left = MAX_WICKETS - wickets;
    return `${battingTeam} won by ${left} wicket${left === 1 ? '' : 's'}`;
  }
  const margin = target - 1 - score;
  if (margin === 0) return 'Match tied';
  return `${bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

/** Batting, bowling and per-over figures for the deliveries of one innings. */
export function scorecard(balls) {
  const batting = new Map();
  const bowling = new Map();
  const overs = new Map();
  const extras = { wide: 0, noball: 0, bye: 0, legbye: 0, total: 0 };

  const batter = (name) => {
    if (!batting.has(name)) {
      batting.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    }
    return batting.get(name);
  };

  for (const b of balls) {
    const bat = batter(b.striker);
    batter(b.nonStriker);
    bat.runs += b.runsBat;
    if (b.extraType !== 'wide') bat.balls += 1;
    if (b.runsBat === 4) bat.fours += 1;
    if (b.runsBat === 6) bat.sixes += 1;
    if (b.wicket) {
      batter(b.dismissed).out = b.wicket === 'runout' ? 'run out' : `${b.wicket} b ${b.bowler}`;
    }

    if (!bowling.has(b.bowler)) bowling.set(b.bowler, { name: b.bowler, balls: 0, runs: 0, wickets: 0 });
    const bowl = bowling.get(b.bowler);
    if (b.legal) bowl.balls += 1;
    const charged = b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras : 0);
    bowl.runs += charged;
    if (BOWLER_WICKETS.has(b.wicket)) bowl.wickets += 1;

    if (b.extraType) {
      extras[b.extraType] += b.extras;
      extras.total += b.extras;
    }

    if (!overs.has(b.over)) overs.set(b.over, { over: b.over, runs: 0, wickets: 0 });
    const over = overs.get(b.over);
    over.runs += b.runsBat + b.extras;
    if (b.wicket) over.wickets += 1;
    over.score = b.score;
    over.legalBalls = b.legalBalls;
  }

  return {
    batting: [...batting.values()].map((p) => ({
      ...p,
      strikeRate: p.balls ? Number(((p.runs * 100) / p.balls).toFixed(1)) : 0,
    })),
    bowling: [...bowling.values()].map((p) => ({
      ...p,
      overs: oversText(p.balls),
      economy: runRate(p.runs, p.balls),
    })),
    overs: [...overs.values()].map((o) => ({ ...o, runRate: runRate(o.score, o.legalBalls) })),
    extras,
  };
}
