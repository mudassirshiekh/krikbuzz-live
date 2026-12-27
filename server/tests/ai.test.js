import { describe, expect, it, vi } from 'vitest';
import { askMatch, UNAVAILABLE, verifiedAnswer } from '../src/ai/ask.js';
import { answerIsGrounded, commentaryIsGrounded } from '../src/ai/guard.js';
import { isAbusive, moderate } from '../src/ai/moderation.js';
import { createProvider } from '../src/ai/provider.js';

vi.spyOn(console, 'error').mockImplementation(() => {});

const none = createProvider({ provider: 'none' });
const replying = (text) => ({ available: true, complete: async () => text });
const failing = { available: true, complete: async () => Promise.reject(new Error('timeout')) };

const ball = (over, ballInOver, extra) => ({
  inningsNo: 1, cycle: 1, over, ballInOver, legal: true, striker: 'Arjun Mehta', nonStriker: 'Kabir Shah',
  bowler: 'Nikhil Shetty', runsBat: 0, extras: 0, extraType: null, wicket: null, dismissed: null,
  battingTeam: 'Mumbai Mariners', bowlingTeam: 'Bengaluru Blazers', target: null, inningsComplete: false,
  result: null, legalBalls: ballInOver, ...extra,
});
const balls = [
  ball(1, 1, { runsBat: 6, score: 6, wickets: 0 }),
  ball(1, 2, { runsBat: 6, score: 12, wickets: 0 }),
  ball(1, 3, { runsBat: 1, score: 13, wickets: 0 }),
  ball(1, 4, { striker: 'Kabir Shah', nonStriker: 'Arjun Mehta', wicket: 'bowled', dismissed: 'Kabir Shah', score: 13, wickets: 1 }),
];

describe('chat moderation', () => {
  it('catches obfuscated abuse locally without calling the provider', async () => {
    for (const text of ['you idiot', 'f.u.c.k this', 'sh1t umpiring', 'fuuuuck']) {
      expect(isAbusive(text), text).toBe(true);
    }
    expect(isAbusive('Classic shot from Shetty, what a class act')).toBe(false);
    const provider = { available: true, complete: vi.fn() };
    expect((await moderate('you moron', provider)).decision).toBe('reject');
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it('follows a structured provider verdict', async () => {
    expect((await moderate('go back home loser', replying('{"allowed":false,"category":"abuse"}'))).decision).toBe('reject');
    expect((await moderate('the field placing seemed odd', replying('{"allowed":true}'))).decision).toBe('allow');
  });

  it('holds unverifiable messages when the provider is missing, failing or malformed', async () => {
    const text = 'your whole family should be ashamed';
    for (const provider of [none, failing, replying('sure, looks fine')]) {
      expect((await moderate(text, provider)).decision).toBe('hold');
    }
    expect((await moderate('What a six! 🔥', none)).decision).toBe('allow');
  });
});

describe('Ask the Match grounding', () => {
  it('computes answers from stored deliveries', () => {
    expect(verifiedAnswer('Who is the top scorer?', balls)).toBe('Arjun Mehta (3 balls) is the top scorer with 13 runs.');
    expect(verifiedAnswer('Who has hit the most sixes?', balls)).toBe('Arjun Mehta has hit the most sixes with 2.');
    expect(verifiedAnswer('How many wickets have fallen?', balls)).toContain('lost 1 wicket ');
    expect(verifiedAnswer('What is the current run rate?', balls)).toContain('is 19.5 ');
    expect(verifiedAnswer('What is the required run rate?', balls)).toContain('no target has been set');
  });

  it('says so when the data cannot answer', async () => {
    for (const question of ['What is the weather like?', 'Who will win?', 'Tell me a joke']) {
      expect(await askMatch({ question, balls, provider: none })).toBe(UNAVAILABLE);
    }
    expect(await askMatch({ question: 'Who is the top scorer?', balls: [], provider: none })).toBe(UNAVAILABLE);
  });

  it('accepts a faithful rephrasing and discards invented claims', async () => {
    const question = 'Who is the top scorer?';
    const verified = verifiedAnswer(question, balls);
    const good = 'Leading the way is Arjun Mehta with 13 runs from 3 balls.';
    expect(await askMatch({ question, balls, provider: replying(good) })).toBe(good);
    for (const bad of [
      'Arjun Mehta has 31 runs from 3 balls.',
      'Virat Kohli has 13 runs from 3 balls.',
      'Arjun Mehta has 13 runs from 3 balls, including 2 sixes.',
      'Arjun Mehta has thirteen runs from 3 balls, 13 in all.',
    ]) {
      expect(await askMatch({ question, balls, provider: replying(bad) })).toBe(verified);
    }
    expect(await askMatch({ question, balls, provider: failing })).toBe(verified);
    expect(answerIsGrounded('Kabir Shah has 13 runs from 3 balls.', verified)).toBe(false);
  });
});

describe('commentary roles (lines seen from the live model)', () => {
  const ball = (extra) => ({
    striker: 'Kabir Shah', nonStriker: 'Arjun Mehta', bowler: 'Rehan Mirza', runsBat: 1, extras: 0,
    wicket: null, dismissed: null, score: 40, wickets: 2, over: 5, ballInOver: 3, target: null, ...extra,
  });

  it('rejects a bowler who bats, a batter who bowls and an unrecorded fielder', () => {
    const wrong = [
      ['Rehan Mirza hits a four off Kabir Shah.', { runsBat: 4 }],
      ['Rehan Mirza hits a single to Kabir Shah.', {}],
      ['Kabir Shah makes a dot ball to Rehan Mirza.', { runsBat: 0 }],
      ['Kabir Shah run out by Rehan Mirza, wicket.', { runsBat: 0, wicket: 'runout', dismissed: 'Kabir Shah' }],
      ['Caught Kabir Shah by Rehan Mirza, wicket.', { runsBat: 0, wicket: 'caught', dismissed: 'Kabir Shah' }],
      ['Kabir Shah takes two runs off Rehan Mirza.', {}],
    ];
    for (const [line, extra] of wrong) expect(commentaryIsGrounded(line, ball(extra)), line).toBe(false);
  });

  it('accepts correct roles, including spelled-out runs that match', () => {
    const right = [
      ['Kabir Shah takes one run off Rehan Mirza.', {}],
      ['Rehan Mirza bowls, Kabir Shah hits a single.', {}],
      ['Rehan Mirza bowls a dot ball to Kabir Shah.', { runsBat: 0 }],
      ['Kabir Shah is bowled! Rehan Mirza takes the wicket.', { runsBat: 0, wicket: 'bowled', dismissed: 'Kabir Shah' }],
    ];
    for (const [line, extra] of right) expect(commentaryIsGrounded(line, ball(extra)), line).toBe(true);
  });
});

describe('commentary grounding', () => {
  const six = balls[0];

  it('accepts a line supported by the delivery', () => {
    expect(commentaryIsGrounded('Mehta launches Shetty for 6!', six)).toBe(true);
  });

  it('rejects invented numbers, players and events', () => {
    for (const line of ['That is 50 for Mehta!', 'Gowda takes it in the deep.', 'Mehta is OUT!', 'A crisp four from Mehta.']) {
      expect(commentaryIsGrounded(line, six), line).toBe(false);
    }
  });
});
