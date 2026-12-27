import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Estimated time until the open over locks, from the server's delivery interval.
 * Display only: the server alone decides when predictions lock.
 */
export default function Countdown({ lastBall, clock }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  if (!lastBall || clock.seq !== lastBall.seq) return null;
  const deliveries = lastBall.inningsComplete ? 1 : 7 - lastBall.ballInOver;
  const total = deliveries * clock.tickMs;
  const left = Math.max(0, total - (now - clock.at));

  return (
    <div className="mt-2">
      <p className="flex items-center gap-2 text-sm">
        <Timer className="size-4 text-gold" />
        {left > 0 ? (
          <>Locks in about <span className="score-digits text-2xl text-gold">{Math.ceil(left / 1000)}s</span></>
        ) : (
          'Locking now…'
        )}
      </p>
      <div aria-hidden className="mt-1 h-1 overflow-hidden rounded bg-night">
        <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${Math.min(100, (left / (7 * clock.tickMs)) * 100)}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted">Wides and no balls add time.</p>
    </div>
  );
}
