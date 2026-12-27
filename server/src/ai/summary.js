// Innings summary: three highlights computed from stored deliveries, optionally
// reworded by the LLM and kept only if every figure and name still matches.
import { scorecard, oversText } from '../../../shared/cricket.js';
import { answerIsGrounded } from './guard.js';
import { parseJson } from './provider.js';
import { wasSkipped } from './resilience.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function inningsHighlights(balls) {
  const card = scorecard(balls);
  const last = balls.at(-1);
  const batter = [...card.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowler = [...card.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const over = [...card.overs].sort((a, b) => b.runs - a.runs || a.over - b.over)[0];

  return {
    innings: last.inningsNo,
    team: last.battingTeam,
    total: `${last.score}/${last.wickets} in ${oversText(last.legalBalls)} overs`,
    highlights: [
      `${batter.name} top-scored with ${plural(batter.runs, 'run')} from ${plural(batter.balls, 'ball')}.`,
      `${bowler.name} led the bowling with ${plural(bowler.wickets, 'wicket')} for ${plural(bowler.runs, 'run')}.`,
      `Over ${over.over} was the most productive with ${plural(over.runs, 'run')}.`,
    ],
  };
}

const SYSTEM = `Reword each of the three verified cricket highlights in the JSON as one punchy sentence.
Keep every number (as digits) and name exactly, and add no other facts. Reply with JSON only: {"highlights":["","",""]}`;

export function createSummariser(provider) {
  const cache = new Map();
  const inFlight = new Set();
  const failures = new Map();

  async function reword(facts) {
    const reply = parseJson(
      await provider.complete({
        system: SYSTEM,
        user: JSON.stringify(facts.highlights),
        json: true,
        timeoutMs: 15_000,
        priority: 'low',
        kind: 'summary',
      }),
    );
    const grounded = facts.highlights.map((fact, i) => answerIsGrounded(String(reply.highlights?.[i] ?? ''), fact));
    return {
      ...facts,
      highlights: facts.highlights.map((fact, i) => (grounded[i] ? reply.highlights[i] : fact)),
      source: grounded.some(Boolean) ? 'ai' : 'stats',
    };
  }

  /** Returns at once with verified text; the AI wording is prepared in the background. */
  return function summarise(balls) {
    const facts = inningsHighlights(balls);
    const key = `${balls[0].matchId}:${facts.innings}:${balls.at(-1).seq}`;
    if (cache.has(key)) return cache.get(key);

    if (provider.available && !inFlight.has(key) && (failures.get(key) ?? 0) < 3) {
      inFlight.add(key);
      reword(facts)
        .then((summary) => {
          cache.set(key, summary);
          if (cache.size > 20) cache.delete(cache.keys().next().value);
        })
        .catch((error) => {
          if (wasSkipped(error)) return;
          failures.set(key, (failures.get(key) ?? 0) + 1);
          console.error(`Innings summary provider: ${error.message}`);
        })
        .finally(() => inFlight.delete(key));
    }
    return { ...facts, source: 'stats' };
  };
}
