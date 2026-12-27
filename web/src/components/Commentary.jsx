import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ballStyle, ballText } from './ScoreHero.jsx';
import AiStatus from './AiStatus.jsx';

const FILTERS = {
  All: () => true,
  Wickets: (b) => b.wicket,
  Boundaries: (b) => b.runsBat === 4 || b.runsBat === 6,
};

export default function Commentary({ balls, ai, preview, onMore }) {
  const [limit, setLimit] = useState(30);
  const [filter, setFilter] = useState('All');
  const matching = balls.filter(FILTERS[filter]);
  const shown = matching.slice(-(preview ?? limit)).reverse();

  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="card-title">{preview ? 'Latest commentary' : 'Ball-by-ball commentary'}</h2>
        <AiStatus ai={ai} />
      </div>
      {!preview && (
        <div role="group" aria-label="Filter commentary" className="mb-3 flex gap-2">
          {Object.keys(FILTERS).map((name) => (
            <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)} className={`btn !min-h-9 ${filter === name ? 'bg-gold text-night' : 'bg-raised'}`}>
              {name}
            </button>
          ))}
        </div>
      )}
      {!shown.length && <p className="text-sm text-muted">{balls.length ? `No ${filter.toLowerCase()} yet in this match.` : 'Commentary starts with the first delivery.'}</p>}
      <ol className="divide-y divide-line">
        {shown.map((b) => (
          <li key={b.seq} className="flex animate-slide gap-3 py-2.5">
            <span className="w-10 shrink-0 pt-1 text-sm font-semibold tabular-nums text-muted">
              {b.over - 1}.{b.ballInOver}
            </span>
            <span className={`score-digits grid size-8 shrink-0 place-items-center rounded-full text-sm ${ballStyle(b)}`}>{ballText(b)}</span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${b.wicket || b.runsBat >= 4 ? 'font-semibold' : ''}`}>{b.commentary}</p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                <span className="tabular-nums">{b.score}/{b.wickets}</span>
                {b.commentarySource === 'ai' ? (
                  <span className="flex items-center gap-1 text-gold"><Sparkles className="size-3" /> AI</span>
                ) : (
                  <span>Auto</span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {preview ? (
        <button className="btn-ghost mt-3 w-full" onClick={onMore}>All commentary</button>
      ) : (
        matching.length > limit && (
          <button className="btn-ghost mt-3 w-full" onClick={() => setLimit(limit + 60)}>Show earlier deliveries</button>
        )
      )}
    </section>
  );
}
