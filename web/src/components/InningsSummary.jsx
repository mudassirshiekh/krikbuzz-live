import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function InningsSummary({ balls }) {
  const [summary, setSummary] = useState(null);
  // Changes each time another innings finishes.
  const finished = balls.findLast((b) => b.inningsComplete)?.seq ?? balls[0]?.cycle;

  useEffect(() => {
    let current = true;
    const load = () =>
      api('/matches/demo/summary')
        .then((data) => current && setSummary(data.summary))
        .catch(() => {});
    load();
    // The AI wording is prepared in the background; look once more for it.
    const again = setTimeout(load, 12_000);
    return () => {
      current = false;
      clearTimeout(again);
    };
  }, [finished]);

  if (!summary) return null;

  return (
    <section className="card">
      <h2 className="card-title">{summary.source === 'ai' ? 'AI innings summary' : 'Innings summary'}</h2>
      <p className="text-sm text-muted">
        {summary.team} · {summary.total}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {summary.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </section>
  );
}
