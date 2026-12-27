import { oversText, requiredRate, runRate, scorecard } from '../../../shared/cricket.js';

export const ballText = (b) => {
  if (b.wicket) return 'W';
  if (b.extraType === 'wide') return `${b.extras}wd`;
  if (b.extraType === 'noball') return `${b.runs}nb`;
  if (b.extraType === 'bye') return `${b.extras}b`;
  if (b.extraType === 'legbye') return `${b.extras}lb`;
  return b.runsBat === 0 ? '•' : String(b.runsBat);
};

const ballStyle = (b) => {
  if (b.wicket) return 'bg-danger text-white';
  if (b.runsBat === 6) return 'bg-live text-night';
  if (b.runsBat === 4) return 'bg-electric text-white';
  if (b.extraType) return 'border border-amber-400 text-amber-300';
  return 'bg-raised text-white';
};

function Stat({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
    </div>
  );
}

export default function ScoreHero({ balls }) {
  const last = balls.at(-1);
  if (!last) {
    return <section className="card text-center text-muted">Waiting for the first delivery…</section>;
  }

  const innings = balls.filter((b) => b.innings === last.innings);
  const card = scorecard(innings);
  const previous = balls.filter((b) => b.innings < last.innings).at(-1);
  const crease = card.batting.filter((p) => !p.out);
  const bowler = card.bowling.find((p) => p.name === last.bowler);
  const needed = last.target ? Math.max(0, last.target - last.score) : null;
  const required = requiredRate(last.target, last.score, last.legalBalls);

  return (
    <section aria-label="Live score" className="card overflow-hidden bg-gradient-to-br from-raised to-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          Match {last.cycle} · T20 · {last.target ? '2nd' : '1st'} innings
        </span>
        <span className="rounded-full bg-live/15 px-3 py-0.5 font-semibold text-live">Simulated live</span>
      </div>

      <h2 className="mt-3 text-base font-semibold">{last.battingTeam}</h2>
      <div className="flex flex-wrap items-end gap-x-4">
        <p className="text-6xl font-black leading-none tracking-tight tabular-nums sm:text-7xl">
          {last.score}
          <span className="text-muted">/{last.wickets}</span>
        </p>
        <p className="pb-1 text-xl tabular-nums text-muted">{oversText(last.legalBalls)} overs</p>
      </div>
      <p className="mt-2 text-sm text-muted">
        {last.result
          ? <strong className="text-base text-live">{last.result}</strong>
          : last.target
            ? `Needs ${needed} from ${120 - last.legalBalls} balls · target ${last.target}`
            : `vs ${last.bowlingTeam}`}
        {previous && !last.result && ` · ${previous.battingTeam} ${previous.score}/${previous.wickets}`}
      </p>

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
        <Stat label="Run rate" value={runRate(last.score, last.legalBalls).toFixed(2)} />
        <Stat label="Required rate" value={required?.toFixed(2) ?? '—'} />
        <Stat label="Extras" value={card.extras.total} />
      </dl>

      {!last.inningsComplete && (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <ul>
            {crease.map((p) => (
              <li key={p.name} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">{p.name}</span>
                <span className="tabular-nums">
                  <strong>{p.runs}</strong> <span className="text-muted">({p.balls})</span>
                </span>
              </li>
            ))}
          </ul>
          {bowler && (
            <p className="flex justify-between gap-2 py-0.5">
              <span className="truncate text-muted">Bowling: {bowler.name}</span>
              <span className="tabular-nums">
                {bowler.wickets}/{bowler.runs} <span className="text-muted">({bowler.overs})</span>
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function RecentBalls({ balls }) {
  return (
    <section aria-label="Recent deliveries" className="card">
      <h2 className="card-title mb-3">Recent deliveries</h2>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {balls.slice(-18).reverse().map((b) => (
          <li
            key={b.seq}
            title={`${b.over - 1}.${b.ballInOver}: ${b.commentary}`}
            className={`grid size-11 shrink-0 animate-pop place-items-center rounded-full text-sm font-bold ${ballStyle(b)}`}
          >
            {ballText(b)}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function EventFlash({ event }) {
  if (!event) return null;
  const [title, style] = event.wicket
    ? ['WICKET!', 'bg-danger text-white']
    : event.runsBat === 6
      ? ['SIX!', 'bg-live text-night']
      : ['FOUR!', 'bg-electric text-white'];

  return (
    <div
      key={event.seq}
      role="status"
      className={`event-flash pointer-events-none fixed inset-x-0 top-20 z-40 mx-auto w-fit animate-flash rounded-2xl px-8 py-3 text-center shadow-2xl ${style}`}
    >
      <p className="text-3xl font-black">{title}</p>
      <p className="whitespace-nowrap text-sm font-semibold">{event.wicket ? event.dismissed : event.striker}</p>
    </div>
  );
}
