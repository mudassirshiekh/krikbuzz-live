// Ordering, deduplication and gap detection for the live ball feed.

/**
 * @param feed { lastSeq, balls } - balls are contiguous and ascending
 * @param incoming balls in any order, possibly duplicated
 * @returns { feed, gap } - gap is true when something is missing after feed.lastSeq
 */
export function mergeBalls(feed, incoming) {
  let { lastSeq, balls } = feed;
  const fresh = new Map(incoming.filter((b) => b.seq > lastSeq).map((b) => [b.seq, b]));
  const appended = [];

  while (fresh.has(lastSeq + 1)) {
    lastSeq += 1;
    appended.push(fresh.get(lastSeq));
    fresh.delete(lastSeq);
  }

  if (appended.length) balls = [...balls, ...appended];
  return { feed: { lastSeq, balls }, gap: fresh.size > 0, appended };
}

/** Keeps only the deliveries of the newest match cycle. */
export function currentCycle(balls) {
  const cycle = balls.at(-1)?.cycle;
  return balls.length && balls[0].cycle !== cycle ? balls.filter((b) => b.cycle === cycle) : balls;
}
