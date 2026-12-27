// Chooses the outcome of the next delivery.

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const WICKET_KINDS = ['bowled', 'caught', 'caught', 'caught', 'lbw', 'runout', 'stumped'];

const OUTCOMES = {
  dot: () => ({}),
  1: () => ({ runsBat: 1 }),
  2: () => ({ runsBat: 2 }),
  3: () => ({ runsBat: 3 }),
  4: () => ({ runsBat: 4 }),
  6: () => ({ runsBat: 6 }),
  wicket: (rng) => ({ wicket: pick(rng, WICKET_KINDS) }),
  wide: () => ({ extras: 1, extraType: 'wide' }),
  noball: (rng) => ({ extras: 1, extraType: 'noball', runsBat: pick(rng, [0, 0, 1, 1, 4]) }),
  bye: (rng) => ({ extras: pick(rng, [1, 1, 2, 4]), extraType: 'bye' }),
  legbye: (rng) => ({ extras: pick(rng, [1, 1, 1, 2]), extraType: 'legbye' }),
};

export const OUTCOME_NAMES = Object.keys(OUTCOMES);

const WEIGHTS = [
  ['dot', 0.317], ['1', 0.33], ['2', 0.08], ['3', 0.01], ['4', 0.11], ['6', 0.055],
  ['wicket', 0.05], ['wide', 0.03], ['noball', 0.008], ['bye', 0.004], ['legbye', 0.006],
];

export function generateDelivery(rng = Math.random, forced) {
  if (forced) return OUTCOMES[forced](rng);
  let roll = rng();
  for (const [name, weight] of WEIGHTS) {
    roll -= weight;
    if (roll <= 0) return OUTCOMES[name](rng);
  }
  return {};
}
