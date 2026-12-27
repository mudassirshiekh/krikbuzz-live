import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ballText } from './ScoreHero.jsx';

export default function Commentary({ balls }) {
  const [limit, setLimit] = useState(20);
  const recent = balls.slice(-limit).reverse();

  return (
    <section className="card">
      <h2 className="card-title mb-3">Ball-by-ball commentary</h2>
      {!recent.length && <p className="text-sm text-muted">Commentary starts with the first delivery.</p>}
      <ol className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
        {recent.map((b) => (
          <li key={b.seq} className="flex animate-slide gap-3 border-l-2 border-line pl-3">
            <span className="w-12 shrink-0 text-sm font-semibold tabular-nums text-muted">
              {b.over - 1}.{b.ballInOver}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${b.wicket || b.runsBat >= 4 ? 'font-semibold' : ''}`}>{b.commentary}</p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                <span>{ballText(b)} · {b.score}/{b.wickets}</span>
                {b.commentarySource === 'ai' ? (
                  <span className="flex items-center gap-1 rounded-full bg-electric/20 px-2 text-blue-300">
                    <Sparkles className="size-3" /> AI
                  </span>
                ) : (
                  <span className="rounded-full border border-line px-2">Auto</span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {balls.length > limit && (
        <button className="btn-ghost mt-3 w-full" onClick={() => setLimit(limit + 40)}>
          Show earlier deliveries
        </button>
      )}
    </section>
  );
}
