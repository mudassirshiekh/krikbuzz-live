// Retries, deadline, circuit breaker and priority around an LLM provider.
// High priority: moderation and Ask. Low priority: commentary and summaries.
import { ProviderError } from './provider.js';

const TRANSIENT = new Set([500, 502, 503, 504]);
const CONFIG = new Set([400, 401, 403, 404]);

function classify(error) {
  if (error.status === 429) return 'rate';
  if (TRANSIENT.has(error.status) || ['TimeoutError', 'AbortError', 'TypeError'].includes(error.name)) {
    return 'transient';
  }
  return CONFIG.has(error.status) ? 'config' : 'other';
}

/** True when a call was skipped without reaching the provider. */
export const wasSkipped = (error) => ['CIRCUIT_OPEN', 'BUSY', 'BUDGET'].includes(error.code);

export function createResilientProvider(base, options = {}) {
  const {
    baseDelayMs = 300,
    failureThreshold = 3,
    cooldownMs = 30_000,
    maxCooldownMs = 5 * 60_000,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    random = Math.random,
    now = Date.now,
  } = options;

  let failures = 0;
  let openUntil = 0; // 0 = circuit closed
  let cooldown = cooldownMs;
  let probing = false;
  let highInFlight = 0;
  let lowInFlight = 0;

  const skipped = (code) => Object.assign(new ProviderError(`LLM call skipped (${code})`), { code });

  const open = (ms) => {
    openUntil = now() + ms;
    cooldown = Math.min(cooldown * 2, maxCooldownMs);
  };

  async function attemptWithRetries(request, attempts) {
    const deadline = now() + (request.timeoutMs ?? 4000);

    for (let attempt = 1; ; attempt += 1) {
      const remaining = deadline - now();
      // Leave room for a retry: earlier attempts do not get the whole budget.
      const timeoutMs = Math.max(250, attempt < attempts ? Math.round(remaining * 0.7) : remaining);
      try {
        return await base.complete({ ...request, timeoutMs });
      } catch (error) {
        const delay = baseDelayMs * 2 ** (attempt - 1) * (0.5 + random());
        if (classify(error) !== 'transient' || attempt >= attempts || now() + delay + 250 > deadline) throw error;
        await sleep(delay);
      }
    }
  }

  async function complete(request) {
    if (!base.available) throw new ProviderError('No LLM provider configured');
    const low = request.priority === 'low';
    // Background work yields to people waiting for moderation or an answer.
    if (low && (highInFlight > 0 || lowInFlight > 0)) throw skipped('BUSY');

    const halfOpen = openUntil !== 0;
    if (halfOpen) {
      // Low priority waits one extra cooldown so the probe goes to a user request first.
      if (now() < openUntil + (low ? cooldownMs : 0) || probing) throw skipped('CIRCUIT_OPEN');
      probing = true;
    }

    if (low) lowInFlight += 1;
    else highInFlight += 1;
    try {
      const text = await attemptWithRetries(request, halfOpen || low ? 1 : 2);
      failures = 0;
      openUntil = 0;
      cooldown = cooldownMs;
      return text;
    } catch (error) {
      // A spent budget is not a provider failure: it must not open the circuit.
      if (wasSkipped(error)) throw error;
      const kind = classify(error);
      failures += 1;
      if (kind === 'rate') open(Math.max(error.retryAfterMs ?? 0, cooldown));
      else if (kind === 'config') open(maxCooldownMs);
      else if (halfOpen || failures >= failureThreshold) open(cooldown);
      throw error;
    } finally {
      if (low) lowInFlight -= 1;
      else highInFlight -= 1;
      if (halfOpen) probing = false;
    }
  }

  return {
    name: base.name,
    available: base.available,
    complete,
    /** 'off' (not configured), 'ok', or 'degraded' (failures, cooling down or no requests left). */
    state: () => (!base.available ? 'off' : failures || openUntil || base.exhausted?.() ? 'degraded' : 'ok'),
  };
}
