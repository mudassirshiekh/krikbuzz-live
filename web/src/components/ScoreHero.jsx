import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { nextCrease, oversText, requiredRate, runRate, scorecard } from '../../../shared/cricket.js';
import TeamCrest, { TEAM_STYLE, teamColor } from './TeamCrest.jsx';

export const ballText = (b) => {
  if (b.wicket) return 'W';
  if (b.extraType === 'wide') return `${b.extras}wd`;
  if (b.extraType === 'noball') return `${b.runs}nb`;
  if (b.extraType === 'bye') return `${b.extras}b`;
  if (b.extraType === 'legbye') return `${b.extras}lb`;
  return b.runsBat === 0 ? '•' : String(b.runsBat);
};

export const ballStyle = (b) => {
  if (b.wicket) return 'bg-danger text-white';
  if (b.runsBat === 6) return 'bg-gold text-night';
  if (b.runsBat === 4) return 'bg-live text-night';
  if (b.extraType) return 'border border-violet-400 text-violet-200';
  return 'bg-raised text-white';
};

const otherTeam = (name) => Object.keys(TEAM_STYLE).find((t) => t !== name);

/** Current innings plus the other side's completed innings of the same match. */
function summarise(balls) {
  const last = balls.at(-1);
  const innings = balls.filter((b) => b.innings === last.innings);
  const previous = balls.findLast((b) => b.innings < last.innings);
  return { last, innings, previous };
}

function TeamBlock({ team, line, batting, align }) {
  const right = align === 'right';
  return (
    <div className={`flex min-w-0 items-center gap-3 ${right ? 'flex-row-reverse text-right' : ''}`}>
      <TeamCrest team={team} className="size-11 sm:size-14" />
      <div className="min-w-0">
        <p className="font-display text-lg font-bold leading-tight sm:text-2xl">{team}</p>
        <p className="text-sm tabular-nums text-muted">{line}</p>
        {batting && (
          <p className="text-xs font-semibold text-live">
            <span className="mr-1 inline-block size-1.5 animate-pulse rounded-full bg-live align-middle" />
            Batting
          </p>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className="bg-panel px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`score-digits text-2xl ${accent ? 'text-gold' : ''}`}>{value}</dd>
    </div>
  );
}

export default function ScoreHero({ balls }) {
  if (!balls.length) {
    return <section className="card py-10 text-center text-muted">The teams are walking out. Waiting for the first ball…</section>;
  }
  const { last, innings, previous } = summarise(balls);
  const card = scorecard(innings);
  const chasing = Boolean(last.target);
  const first = chasing && previous ? previous.battingTeam : last.battingTeam;
  const needed = chasing ? Math.max(0, last.target - last.score) : null;
  const ballsLeft = 120 - last.legalBalls;
  const lineFor = (team) => {
    if (team === last.battingTeam) return `${last.score}/${last.wickets} (${oversText(last.legalBalls)})`;
    if (previous?.battingTeam === team) return `${previous.score}/${previous.wickets} (${oversText(previous.legalBalls)})`;
    return 'Yet to bat';
  };
  const bowler = card.bowling.find((p) => p.name === last.bowler);
  const crease = nextCrease(last);
  const status = last.result
    ?? (last.inningsComplete
      ? `Innings break · ${otherTeam(last.battingTeam)} need ${last.score + 1}`
      : chasing
        ? `${last.battingTeam} need ${needed} from ${ballsLeft} balls`
        : `${last.battingTeam} are setting a target`);

  return (
    <section
      aria-label="Live score"
      className="overflow-hidden rounded-2xl border border-line bg-panel"
      style={{ borderTop: `3px solid ${teamColor(last.battingTeam)}` }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 text-xs font-medium text-muted">
        <span>Krikbuzz Premier League · Match {last.cycle} · T20</span>
        <span className="shrink-0 text-gold">{last.result ? 'Result' : chasing ? '2nd innings' : '1st innings'}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 px-4 pt-4">
        {[first, otherTeam(first)].map((team, i) => (
          <TeamBlock key={team} team={team} line={lineFor(team)} batting={team === last.battingTeam && !last.inningsComplete} align={i ? 'right' : 'left'} />
        ))}
      </div>

      <div className="px-4 py-4 text-center">
        <p className="flex items-baseline justify-center gap-3">
          <span key={last.score} className="score-digits animate-slide text-8xl sm:text-9xl">
            {last.score}
            <span className="text-muted">/{last.wickets}</span>
          </span>
          <span className="score-digits text-3xl text-muted">{oversText(last.legalBalls)} ov</span>
        </p>
        <p className={`mt-1 font-display text-xl font-semibold ${last.result ? 'text-gold' : 'text-white'}`}>{status}</p>
      </div>

      <dl className="grid grid-cols-4 gap-px border-y border-line bg-line text-center">
        <Stat label="Run rate" value={runRate(last.score, last.legalBalls).toFixed(2)} />
        <Stat label="Req. rate" value={requiredRate(last.target, last.score, last.legalBalls)?.toFixed(2) ?? '—'} accent={chasing} />
        <Stat label="Target" value={last.target ?? '—'} accent={chasing} />
        <Stat label="Balls left" value={last.inningsComplete ? '—' : ballsLeft} />
      </dl>

      {!last.inningsComplete && (
        <div className="grid gap-x-6 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[3fr_2fr]">
          <ul aria-label="Batters at the crease">
            {crease.map((name, i) => {
              const p = card.batting.find((x) => x.name === name);
              return (
                <li key={name ?? 'incoming'} className="flex items-center gap-2 py-0.5">
                  <span aria-hidden className={`h-4 w-1 rounded ${i === 0 ? 'bg-gold' : 'bg-line'}`} />
                  <span className={`min-w-0 flex-1 truncate ${i === 0 ? 'font-semibold' : ''}`}>
                    {name ?? <span className="text-muted">New batter coming in</span>}
                    {i === 0 && name && <span className="ml-2 text-xs text-gold">on strike</span>}
                  </span>
                  {name && (
                    <span className="score-digits text-lg">
                      {p?.runs ?? 0} <span className="font-sans text-xs font-normal text-muted">({p?.balls ?? 0})</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {bowler && (
            <p className="flex items-center justify-between gap-2 border-t border-line pt-2 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
              <span className="min-w-0 truncate">
                <span className="block text-xs text-muted">Bowling</span>
                {bowler.name}
              </span>
              <span className="score-digits text-lg">
                {bowler.wickets}/{bowler.runs} <span className="font-sans text-xs font-normal text-muted">({bowler.overs})</span>
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function CompactScore({ balls, onClick }) {
  const last = balls.at(-1);
  if (!last) return null;
  return (
    <button onClick={onClick} className="card flex w-full cursor-pointer items-center gap-3 !py-2 text-left">
      <TeamCrest team={last.battingTeam} className="size-9" />
      <span className="score-digits text-3xl">{last.score}/{last.wickets}</span>
      <span className="text-sm text-muted">{oversText(last.legalBalls)} ov</span>
      <span className="ml-auto text-right text-xs text-muted">
        {last.result ?? (last.target ? `Need ${Math.max(0, last.target - last.score)} from ${120 - last.legalBalls}` : TEAM_STYLE[last.battingTeam]?.city)}
      </span>
    </button>
  );
}

export function CurrentOver({ balls }) {
  const last = balls.at(-1);
  if (!last) return null;
  const over = balls.filter((b) => b.innings === last.innings && b.over === last.over);
  const remaining = last.inningsComplete ? 0 : 6 - last.ballInOver;
  const runs = over.reduce((sum, b) => sum + b.runs, 0);

  return (
    <section aria-label="Current over" className="card">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="card-title">Over {last.over}</h2>
        <p className="text-sm text-muted">
          <span className="score-digits text-xl text-white">{runs}</span> runs · {last.bowler}
        </p>
      </div>
      <ol className="flex flex-wrap gap-2">
        {over.map((b) => (
          <li key={b.seq} title={b.commentary} className={`score-digits grid size-11 animate-pop place-items-center rounded-full text-xl ${ballStyle(b)}`}>
            {ballText(b)}
          </li>
        ))}
        {Array.from({ length: remaining }, (_, i) => (
          <li key={`next-${i}`} aria-label="Ball to come" className="size-11 rounded-full border border-dashed border-line" />
        ))}
      </ol>
      <h3 className="mb-2 mt-4 text-xs font-medium text-muted">Recent deliveries</h3>
      <ol className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {balls.slice(-24).reverse().map((b, i, list) => (
          <li key={b.seq} className="flex shrink-0 items-center gap-1.5">
            {i > 0 && list[i - 1].over !== b.over && <span aria-hidden className="h-5 w-px bg-gold/60" />}
            <span title={`${b.over - 1}.${b.ballInOver}: ${b.commentary}`} className={`score-digits grid size-8 place-items-center rounded-full text-sm ${ballStyle(b)}`}>
              {ballText(b)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function EventFlash({ event }) {
  if (!event || event.inningsComplete) return null;
  const [title, style] = event.wicket
    ? ['WICKET', 'bg-danger text-white']
    : event.runsBat === 6
      ? ['SIX', 'bg-gold text-night']
      : ['FOUR', 'bg-live text-night'];

  return (
    <div key={event.seq} role="status" className="pointer-events-none fixed inset-x-0 top-24 z-40 mx-auto w-fit">
      <div className={`event-flash relative animate-flash rounded-xl px-10 py-3 text-center shadow-2xl ${style}`}>
        <span aria-hidden className="absolute inset-0 animate-ring rounded-xl border-4 border-current opacity-0" />
        <p className="score-digits text-6xl tracking-widest">{title}</p>
        <p className="whitespace-nowrap text-sm font-semibold">{event.wicket ? event.dismissed : event.striker}</p>
      </div>
    </div>
  );
}

/** Non-blocking card shown when an innings or match finishes. */
export function InningsBreak({ event }) {
  const [shown, setShown] = useState(null);

  useEffect(() => {
    if (event?.inningsComplete) setShown(event);
  }, [event]);

  useEffect(() => {
    if (!shown) return undefined;
    const close = () => setShown(null);
    const onKey = (e) => e.key === 'Escape' && close();
    const timer = setTimeout(close, 7000);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-40 px-4 lg:bottom-8">
      <div className="pointer-events-auto relative mx-auto max-w-md animate-rise rounded-2xl border border-gold bg-panel p-5 text-center shadow-2xl">
        <button onClick={() => setShown(null)} aria-label="Dismiss" className="btn absolute right-1 top-1 size-11 px-0 text-muted">
          <X className="size-4" />
        </button>
        <TeamCrest team={shown.battingTeam} className="mx-auto size-16" />
        <p className="mt-2 text-xs font-semibold text-gold">{shown.result ? 'Match result' : 'Innings complete'}</p>
        <p className="score-digits mt-1 text-3xl">{shown.result ?? `${shown.battingTeam} ${shown.score}/${shown.wickets}`}</p>
        <p className="mt-1 text-sm text-muted">
          {shown.result ? 'A new match starts right away.' : `${otherTeam(shown.battingTeam)} need ${shown.score + 1} to win.`}
        </p>
      </div>
    </div>
  );
}
