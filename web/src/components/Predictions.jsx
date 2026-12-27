import { Lock, LockOpen, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BUCKETS, predictionWindow } from '../../../shared/cricket.js';
import { api } from '../lib/api.js';
import Countdown from './Countdown.jsx';

const inningsLabel = (n) => `Match ${Math.ceil(n / 2)}, ${n % 2 ? '1st' : '2nd'} innings`;

export function Predictions({ lastBall, clock, live, leaderboard, token, user, onSignIn }) {
  const [mine, setMine] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = predictionWindow({
    inningsNo: lastBall?.innings ?? 0,
    startedOver: lastBall?.over ?? 0,
    inningsComplete: lastBall?.inningsComplete ?? false,
  });
  const find = (innings, over) => mine.find((p) => p.innings === innings && p.over === over);
  const picked = find(open.innings, open.over);
  const inPlay = lastBall && !lastBall.inningsComplete ? find(lastBall.innings, lastBall.over) : null;

  const load = useCallback(() => {
    if (!token) return setMine([]);
    api('/matches/demo/predictions/me', { token })
      .then((data) => setMine(data.predictions))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    load();
    setError('');
  }, [load, open.innings, open.over, leaderboard]);

  const predict = async (bucket) => {
    setBusy(true);
    setError('');
    try {
      await api('/matches/demo/predictions', { method: 'POST', token, body: { ...open, bucket } });
      load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const settled = mine.filter((p) => p.status !== 'PENDING').slice(0, 3);

  return (
    <section className="card">
      <h2 className="card-title">Predict the over</h2>
      <p className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-live">
        <LockOpen className="size-4" /> Open: over {open.over}
      </p>
      <p className="text-xs text-muted">
        {inningsLabel(open.innings)} · locks when its first ball is bowled · exact 10 pts, adjacent 3
      </p>

      {live && <Countdown lastBall={lastBall} clock={clock} />}

      <div role="group" aria-label={`Runs in over ${open.over}`} className="mt-3 grid grid-cols-3 gap-2">
        {BUCKETS.map((bucket) => (
          <button
            key={bucket}
            disabled={busy || Boolean(picked) || (user && user.role !== 'fan')}
            aria-pressed={picked?.bucket === bucket}
            onClick={() => (token ? predict(bucket) : onSignIn())}
            className={`score-digits !min-h-14 !text-2xl ${picked?.bucket === bucket ? 'btn bg-gold text-night !opacity-100' : 'btn-ghost'}`}
          >
            {bucket}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 text-sm">
        {picked && <span className="text-live">Your pick for over {open.over} is in: {picked.bucket} runs.</span>}
        {error && <span role="alert" className="text-danger">{error}</span>}
        {!token && <span className="text-muted">Sign in to play.</span>}
        {user?.role === 'admin' && <span className="text-muted">Predictions are for fan accounts.</span>}
      </p>

      {lastBall && !lastBall.inningsComplete && (
        <p className="mt-2 flex items-center gap-2 rounded-xl bg-night px-3 py-2 text-sm text-muted">
          <Lock className="size-4 shrink-0" /> Over {lastBall.over} is locked
          {inPlay ? ` · your pick: ${inPlay.bucket}` : ''}
        </p>
      )}

      {settled.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-muted">
          {settled.map((p) => (
            <li key={`${p.innings}-${p.over}`} className="flex justify-between">
              <span>Over {p.over}: you picked {p.bucket}{p.status === 'VOID' ? '' : `, ${p.actualRuns} scored`}</span>
              <span className={p.points ? 'font-semibold text-live' : ''}>
                {p.status === 'VOID' ? 'void' : `+${p.points}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Leaderboard({ rows, userId }) {
  return (
    <section className="card">
      <h2 className="card-title flex items-center gap-2">
        <Trophy className="size-4 text-gold" /> Leaderboard
      </h2>
      {!rows.length ? (
        <p className="mt-2 text-sm text-muted">No settled predictions yet. Be the first on the board.</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {rows.slice(0, 10).map((row) => (
            <li
              key={row.userId}
              className={`flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm ${row.userId === userId ? 'bg-electric/20' : ''}`}
            >
              <span className={`score-digits grid size-7 place-items-center rounded-full text-base ${['bg-gold text-night', 'bg-slate-300 text-night', 'bg-amber-700 text-white'][row.rank - 1] ?? 'text-muted'}`}>
                {row.rank}
              </span>
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              <span className="text-xs text-muted">{row.correct}/{row.played} exact</span>
              <span className="score-digits w-10 text-right text-xl">{row.points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
