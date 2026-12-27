import { describe, expect, it, vi } from 'vitest';
import { createBudget, withBudget } from '../src/ai/budget.js';
import { createResilientProvider } from '../src/ai/resilience.js';
import { loadConfig } from '../src/config.js';

const memory = () => ({ aiRequest: { create: async () => {}, deleteMany: async () => {}, findMany: async () => [] } });

function setup(limits) {
  let clock = 1_000_000;
  const complete = vi.fn(async () => 'ok');
  const budget = createBudget({ prisma: memory(), limits, now: () => clock });
  const provider = createResilientProvider(withBudget({ name: 'fake', available: true, complete }, budget));
  const send = (kind, priority) => provider.complete({ system: '', user: '', kind, priority });
  return { provider, complete, send, advance: (ms) => (clock += ms) };
}

describe('daily AI request budget', () => {
  it('stops background work at its cap and keeps the rest for users', async () => {
    const { send, complete, provider } = setup({ total: 4, commentary: 2, summary: 1 });
    await send('commentary', 'low');
    await send('commentary', 'low');
    await expect(send('commentary', 'low')).rejects.toMatchObject({ code: 'BUDGET' });
    await expect(send('ask')).resolves.toBe('ok');
    expect(provider.state()).toBe('ok');
    await expect(send('moderation')).resolves.toBe('ok');
    await expect(send('ask')).rejects.toMatchObject({ code: 'BUDGET' });
    expect(complete).toHaveBeenCalledTimes(4);
    expect(provider.state()).toBe('degraded');
  });

  it('frees requests after 24 hours, without opening the circuit meanwhile', async () => {
    const { send, advance, provider } = setup({ total: 1 });
    await send('ask');
    for (let i = 0; i < 5; i += 1) await expect(send('ask')).rejects.toMatchObject({ code: 'BUDGET' });
    advance(24 * 60 * 60_000 + 1);
    await expect(send('ask')).resolves.toBe('ok');
    expect(provider.state()).toBe('degraded'); // the single request is used again
  });
});

describe('AI settings', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'x'.repeat(32) };
  const rpm = (value) => loadConfig({ ...base, AI_COMMENTARY_RPM: value }).ai.commentaryRpm;

  it('accepts a fractional commentary rate, and 0 to switch it off', () => {
    expect(rpm('0.2')).toBe(0.2);
    expect(rpm('0')).toBe(0);
    expect(rpm('')).toBe(0.5);
    expect(rpm('-1')).toBe(0.5);
    expect(loadConfig(base).ai.limits).toEqual({ total: 90, commentary: 24, summary: 6, review: 6 });
  });
});
