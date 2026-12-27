import { describe, expect, it } from 'vitest';
import {
  applyDelivery, bucketFor, matchResult, newInningsState, predictionWindow, scorecard, scorePrediction,
} from '../../shared/cricket.js';
import { mergeBalls } from '../../shared/feed.js';

const players = Array.from({ length: 11 }, (_, i) => `P${i + 1}`);
const fresh = (target = null) => newInningsState({ battingPlayers: players, bowlers: ['B1', 'B2', 'B3', 'B4', 'B5'], target });

function bowl(state, deliveries) {
  const balls = [];
  for (const d of deliveries) {
    const result = applyDelivery(state, d);
    state = result.state;
    balls.push(result.facts);
  }
  return { state, balls };
}

const wide = { extras: 1, extraType: 'wide' };
const noball = { extras: 1, extraType: 'noball' };

describe('legal balls and overs', () => {
  it('does not count wides or no balls towards the over', () => {
    const { state, balls } = bowl(fresh(), [{}, wide, noball, {}, {}, {}, {}]);
    expect(state.legalBalls).toBe(5);
    expect(balls.at(-1)).toMatchObject({ over: 1, ballInOver: 5 });
    const last = bowl(state, [{}, {}]).balls;
    expect(last[0]).toMatchObject({ over: 1, ballInOver: 6 });
    expect(last[1]).toMatchObject({ over: 2, ballInOver: 1, bowler: 'B2' });
  });

  it('keeps the same bowler through an over that starts with a wide', () => {
    const { balls } = bowl(fresh(), [...Array(6).fill({}), wide, {}]);
    expect(balls.slice(-2).map((b) => b.bowler)).toEqual(['B2', 'B2']);
  });

  it('rotates strike on odd runs and at the end of an over', () => {
    expect(bowl(fresh(), [{ runsBat: 1 }]).state.striker).toBe('P2');
    expect(bowl(fresh(), Array(6).fill({})).state.striker).toBe('P2');
    expect(bowl(fresh(), [{ extras: 2, extraType: 'wide' }]).state.striker).toBe('P2');
  });

  it('ends the innings after 120 legal balls', () => {
    const { state } = bowl(fresh(), Array(120).fill({}));
    expect(state.complete).toBe(true);
    expect(() => applyDelivery(state, {})).toThrow();
  });
});

describe('extras and wickets', () => {
  it('charges wides and no balls, but not byes, to the bowler', () => {
    const { balls, state } = bowl(fresh(), [wide, { ...noball, runsBat: 4 }, { extras: 2, extraType: 'bye' }]);
    const card = scorecard(balls);
    expect(state.score).toBe(8);
    expect(card.bowling[0]).toMatchObject({ runs: 6, balls: 1 });
    expect(card.extras).toMatchObject({ wide: 1, noball: 1, bye: 2, total: 4 });
    expect(card.batting.find((p) => p.name === 'P1')).toMatchObject({ runs: 4, balls: 2, fours: 1 });
  });

  it('brings in the next batter and credits the bowler except for run outs', () => {
    const { balls, state } = bowl(fresh(), [{ wicket: 'bowled' }, { wicket: 'runout' }]);
    expect(state.wickets).toBe(2);
    expect(state.striker).toBe('P4');
    expect(scorecard(balls).bowling[0].wickets).toBe(1);
  });

  it('protects the batter on a free hit', () => {
    const { state, balls } = bowl(fresh(), [noball, wide, { wicket: 'caught' }]);
    expect(balls[2]).toMatchObject({ freeHit: true, wicket: null });
    expect(state.wickets).toBe(0);
    expect(state.freeHit).toBe(false);
  });

  it('ends the innings at ten wickets or when the target is reached', () => {
    expect(bowl(fresh(), Array(10).fill({ wicket: 'bowled' })).state.complete).toBe(true);
    expect(bowl(fresh(5), [{ runsBat: 4 }, { runsBat: 1 }]).state.complete).toBe(true);
  });

  it('describes results', () => {
    const base = { battingTeam: 'A', bowlingTeam: 'B', target: 101 };
    expect(matchResult({ ...base, score: 101, wickets: 7 })).toBe('A won by 3 wickets');
    expect(matchResult({ ...base, score: 90, wickets: 10 })).toBe('B won by 10 runs');
    expect(matchResult({ ...base, score: 100, wickets: 10 })).toBe('Match tied');
  });
});

describe('prediction rules', () => {
  it('buckets runs and scores exact, adjacent and non-adjacent picks', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketFor)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
    expect(scorePrediction('0-5', '0-5')).toBe(10);
    expect(scorePrediction('6-10', '11+')).toBe(3);
    expect(scorePrediction('0-5', '11+')).toBe(0);
  });

  it('opens only the next unstarted over', () => {
    const at = (inningsNo, startedOver, inningsComplete = false) =>
      predictionWindow({ inningsNo, startedOver, inningsComplete });
    expect(at(0, 0)).toEqual({ innings: 1, over: 1 });
    expect(at(1, 3)).toEqual({ innings: 1, over: 4 });
    expect(at(1, 20)).toEqual({ innings: 2, over: 1 });
    expect(at(2, 7, true)).toEqual({ innings: 3, over: 1 });
  });
});

describe('client feed merging', () => {
  const b = (seq) => ({ seq });

  it('drops duplicates and appends in order', () => {
    const { feed, gap } = mergeBalls({ lastSeq: 2, balls: [b(1), b(2)] }, [b(4), b(2), b(3), b(3)]);
    expect(feed.balls.map((x) => x.seq)).toEqual([1, 2, 3, 4]);
    expect(gap).toBe(false);
  });

  it('reports a gap and does not skip past it', () => {
    const { feed, gap } = mergeBalls({ lastSeq: 2, balls: [] }, [b(5)]);
    expect(gap).toBe(true);
    expect(feed.lastSeq).toBe(2);
  });
});
