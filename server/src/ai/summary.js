// Innings summary: three highlights computed from stored deliveries, optionally
// reworded by the LLM and kept only if every figure and name still matches.
import { scorecard, oversText } from '../../../shared/cricket.js';
import { answerIsGrounded } from './guard.js';
import { parseJson } from './provider.js';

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

  return async function summarise(balls) {
    const facts = inningsHighlights(balls);
    const key = `${balls[0].matchId}:${facts.innings}:${balls.at(-1).seq}`;
    if (cache.has(key)) return cache.get(key);

    const summary = { ...facts, source: 'stats' };
    if (provider.available) {
      try {
        const reply = parseJson(
          await provider.complete({ system: SYSTEM, user: JSON.stringify(facts.highlights), json: true, timeoutMs: 5000 }),
        );
        const grounded = facts.highlights.map((fact, i) => answerIsGrounded(String(reply.highlights?.[i] ?? ''), fact));
        if (grounded.some(Boolean)) {
          summary.highlights = facts.highlights.map((fact, i) => (grounded[i] ? reply.highlights[i] : fact));
          summary.source = 'ai';
        }
      } catch (error) {
        console.error(`Innings summary provider: ${error.message}`);
        return summary; // not cached, so a later request can try again
      }
    }
    cache.set(key, summary);
    if (cache.size > 20) cache.delete(cache.keys().next().value);
    return summary;
  };
}
