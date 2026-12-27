import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

/** 'ok' | 'degraded' | 'off', or null when unknown. */
export function useAiStatus() {
  const [ai, setAi] = useState(null);
  useEffect(() => {
    const load = () => api('/ai/status').then((data) => setAi(data.ai)).catch(() => setAi(null));
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, []);
  return ai;
}

const LABELS = {
  ok: ['AI on', 'bg-live'],
  degraded: ['AI busy · showing verified data', 'bg-gold'],
  off: ['Verified data mode', 'bg-muted'],
};

export default function AiStatus({ ai }) {
  if (!LABELS[ai]) return null;
  const [label, dot] = LABELS[ai];
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
