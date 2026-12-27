// Caps what the app sends to the LLM in any 24 hours, so background work cannot
// use up a free-tier daily quota. Every HTTP attempt counts, retries included,
// and the count is stored so that restarts and redeploys do not reset it.
import { ProviderError } from './provider.js';

const DAY_MS = 24 * 60 * 60_000;

/** `limits.total` bounds everything; `limits[kind]` bounds one kind of request. */
export function createBudget({ prisma, limits, now = Date.now }) {
  let used = [];

  const allows = (kind) => {
    used = used.filter((u) => u.at > now() - DAY_MS);
    if (used.length >= limits.total) return false;
    const cap = limits[kind];
    return cap === undefined || used.filter((u) => u.kind === kind).length < cap;
  };

  return {
    async load() {
      const since = new Date(now() - DAY_MS);
      await prisma.aiRequest.deleteMany({ where: { createdAt: { lt: since } } });
      const rows = await prisma.aiRequest.findMany({ where: { createdAt: { gte: since } } });
      used = rows.map((r) => ({ kind: r.kind, at: r.createdAt.getTime() }));
    },
    /** Reserves one request, or returns false when that kind has none left. */
    async take(kind) {
      if (!allows(kind)) return false;
      const at = now();
      used.push({ kind, at });
      await prisma.aiRequest.create({ data: { kind, createdAt: new Date(at) } });
      return true;
    },
    /** True when even user requests have none left. */
    exhausted: () => !allows('ask'),
  };
}

export function withBudget(base, budget) {
  return {
    name: base.name,
    available: base.available,
    exhausted: budget.exhausted,
    async complete(request) {
      if (!(await budget.take(request.kind ?? 'other'))) {
        throw Object.assign(new ProviderError('LLM call skipped (BUDGET)'), { code: 'BUDGET' });
      }
      return base.complete(request);
    },
  };
}
