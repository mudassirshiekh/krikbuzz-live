// Checks that model output does not state anything the verified facts do not.
import { ALL_PLAYERS, TEAMS } from '../engine/teams.js';

export const numbersIn = (text) => (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

const NUMBER_WORDS =
  /\b(zero|one|two|three|five|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|dozen|first-ball|double|triple|hat-?trick|century)\b/i;

/** Spelled-out quantities would bypass the digit check. "four"/"six" name boundaries, so callers check them. */
export const hasNumberWords = (text) => NUMBER_WORDS.test(text);

const nameParts = (name) => [name, ...name.split(' ')];

export function playersIn(text) {
  const lower = text.toLowerCase();
  return ALL_PLAYERS.filter((player) =>
    nameParts(player).some((part) => new RegExp(`\\b${part.toLowerCase()}\\b`).test(lower)),
  );
}

export function teamsIn(text) {
  const lower = text.toLowerCase();
  return TEAMS.filter((t) => t.name.toLowerCase().split(' ').some((w) => lower.includes(w))).map((t) => t.name);
}

const RUN_WORDS = { one: 1, two: 2, three: 3 };
const SPELLED_RUNS = /\b(one|two|three)\b/gi;

const mention = (name) => `(?:${[name, ...name.split(' ')].join('|')})(?:'s)?`;

/** True when a line puts the bowler or the batter in the other one's place. */
function swapsRoles(text, ball) {
  const bowler = mention(ball.bowler);
  const batter = mention(ball.striker);
  const bats = 'hits?|smash\\w*|scores?|scored|drives?|pulls?|sweeps?|manages?|collects?|adds?';
  const rules = [
    // The bowler does not bat. "takes" is left out on a wicket: bowlers take wickets.
    `\\b${bowler}\\s+(?:\\w+\\s+)?(?:${bats}${ball.wicket ? '' : '|takes?'})\\b`,
    `\\b${batter}\\s+(?:\\w+\\s+)?(?:bowls?|delivers?|makes a dot ball)\\b`,
    // A delivery goes to the batter, and runs come off the bowler.
    `\\bto\\s+${bowler}\\b`,
    `\\boff\\s+${batter}\\b`,
  ];
  // The fielder is not recorded, so a catch, stumping or run out cannot be credited.
  if (['caught', 'stumped', 'runout'].includes(ball.wicket)) {
    rules.push(
      `\\b(?:caught|stumped|run out)\\b[^.!,]*\\bby\\s+${bowler}\\b`,
      `\\b${bowler}\\s+(?:\\w+\\s+)?(?:catches|stumps|runs? out|ran out)\\b`,
    );
  }
  return rules.some((rule) => new RegExp(rule, 'i').test(text));
}

/** True when `text` only uses numbers, players and cricket events supported by one delivery. */
export function commentaryIsGrounded(text, ball) {
  if (!text || text.length > 200 || swapsRoles(text, ball)) return false;

  // "one run" is normal commentary: allowed only when it matches this delivery's runs.
  const runs = [ball.runsBat, ball.extras, ball.runsBat + ball.extras];
  const spelled = text.match(SPELLED_RUNS) ?? [];
  if (spelled.some((word) => !runs.includes(RUN_WORDS[word.toLowerCase()]))) return false;
  if (hasNumberWords(text.replace(SPELLED_RUNS, ''))) return false;

  const allowed = new Set(
    [
      ball.runsBat, ball.extras, ball.runsBat + ball.extras, ball.score, ball.wickets, ball.over,
      ball.over - 1, ball.ballInOver, Number(`${ball.over - 1}.${ball.ballInOver}`), ball.target,
    ].filter((n) => n !== null && n !== undefined),
  );
  if (numbersIn(text).some((n) => !allowed.has(n))) return false;

  const involved = new Set([ball.striker, ball.nonStriker, ball.bowler, ball.dismissed]);
  if (playersIn(text).some((p) => !involved.has(p))) return false;

  if (!ball.wicket && /\b(out|wicket|bowled|caught|lbw|stumped|dismiss\w*|departs)\b/i.test(text)) return false;
  if (ball.runsBat !== 6 && /\b(six|sixer|maximum)\b/i.test(text)) return false;
  if (ball.runsBat !== 4 && /\b(four|boundary)\b/i.test(text)) return false;
  return true;
}

/** True when a rephrased answer keeps exactly the figures and names of the verified answer. */
export function answerIsGrounded(text, verified) {
  if (!text || text.length > 400 || hasNumberWords(text)) return false;

  const same = (a, b) => {
    const x = new Set(a);
    const y = new Set(b);
    return x.size === y.size && [...x].every((v) => y.has(v));
  };
  if (!same(numbersIn(text), numbersIn(verified))) return false;
  if (!same(playersIn(text), playersIn(verified))) return false;
  if (teamsIn(text).some((t) => !teamsIn(verified).includes(t))) return false;

  // Cricket claims that must not appear unless the verified answer makes them.
  const claims = [/\bsix(es)?\b/i, /\bfours?\b/i, /\bwickets?\b/i, /\brequired\b/i, /\b(won|wins|lost|tied)\b/i];
  return claims.every((claim) => claim.test(verified) || !claim.test(text));
}
