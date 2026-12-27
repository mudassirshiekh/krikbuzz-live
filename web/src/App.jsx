import { Activity, MessageCircle, Mic, Table2, Trophy, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAiStatus } from './components/AiStatus.jsx';
import Ask from './components/Ask.jsx';
import AuthDialog from './components/AuthDialog.jsx';
import Chat from './components/Chat.jsx';
import Commentary from './components/Commentary.jsx';
import Header from './components/Header.jsx';
import InningsSummary from './components/InningsSummary.jsx';
import Momentum from './components/Momentum.jsx';
import { Leaderboard, Predictions } from './components/Predictions.jsx';
import RunRateChart from './components/RunRateChart.jsx';
import ScoreHero, { CompactScore, CurrentOver, EventFlash, InningsBreak } from './components/ScoreHero.jsx';
import Scorecard from './components/Scorecard.jsx';
import { useAuth } from './hooks/useAuth.js';
import { useLiveMatch } from './hooks/useLiveMatch.js';
import { useWicketAlerts } from './hooks/useWicketAlerts.js';
import { api } from './lib/api.js';

const TABS = [
  ['live', 'Live', Activity],
  ['card', 'Scorecard', Table2],
  ['comm', 'Commentary', Mic],
  ['play', 'Predictions', Trophy],
];
const MOBILE_TABS = [...TABS, ['chat', 'Chat', MessageCircle]];
const WIDE = '(min-width: 1024px)';

function useWideScreen() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/** Lets an admin force outcomes, useful when demonstrating. */
function AdminControls({ token }) {
  const [error, setError] = useState('');
  const force = (outcome) =>
    api('/matches/demo/simulate', { method: 'POST', token, body: { outcome } })
      .then(() => setError(''))
      .catch((e) => setError(e.message));

  return (
    <section className="card">
      <h2 className="card-title mb-2 flex items-center gap-2">
        <Zap className="size-4 text-gold" /> Admin: bowl now
      </h2>
      <div className="flex flex-wrap gap-2">
        {['4', '6', 'wicket', 'wide', 'noball', 'dot'].map((o) => (
          <button key={o} className="btn-ghost" onClick={() => force(o)}>{o}</button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

export default function App() {
  const { balls, leaderboard, messages, status, loading, event, clock } = useLiveMatch();
  const { token, user, authenticate, logout } = useAuth();
  const alerts = useWicketAlerts(event);
  const ai = useAiStatus();
  const wide = useWideScreen();
  const [selected, setTab] = useState('live');
  const [authOpen, setAuthOpen] = useState(false);
  const [askHistory, setAskHistory] = useState([]);
  const signIn = () => setAuthOpen(true);
  const tab = wide && selected === 'chat' ? 'live' : selected;
  const go = (id) => {
    setTab(id);
    window.scrollTo(0, 0);
  };

  const ask = <Ask ai={ai} history={askHistory} setHistory={setAskHistory} />;
  const chat = <Chat messages={messages} token={token} userId={user?.id} onSignIn={signIn} />;
  const predict = (
    <>
      <Predictions lastBall={balls.at(-1)} clock={clock} live={status === 'live'} leaderboard={leaderboard} token={token} user={user} onSignIn={signIn} />
      <Leaderboard rows={leaderboard} userId={user?.id} />
    </>
  );
  const admin = user?.role === 'admin' && <AdminControls token={token} />;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-3 focus:text-night">
        Skip to content
      </a>
      <Header tabs={TABS} tab={tab} onTab={go} status={status} alerts={alerts} user={user} onSignIn={signIn} onLogout={logout} />
      <EventFlash event={event} />
      <InningsBreak event={event} />

      <main id="main" className="mx-auto max-w-7xl px-3 pb-24 pt-4 sm:px-4 lg:pb-8">
        {loading ? (
          <div aria-busy="true" aria-label="Loading match" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
            {status === 'offline' && (
              <p role="alert" className="card !border-danger lg:col-span-2">Can’t reach the match server. Retrying…</p>
            )}
            <div className="skeleton h-96" />
            <div className="skeleton h-64" />
            <div className="skeleton h-40" />
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="flex min-w-0 flex-col gap-4">
              {wide || tab === 'live' ? <ScoreHero balls={balls} /> : <CompactScore balls={balls} onClick={() => go('live')} />}
              {tab === 'live' && (
                <>
                  <CurrentOver balls={balls} />
                  {!wide && ask}
                  {!wide && admin}
                  <Momentum balls={balls} />
                  <RunRateChart balls={balls} />
                  <Commentary balls={balls} ai={ai} preview={6} onMore={() => go('comm')} />
                </>
              )}
              {tab === 'card' && (
                <>
                  <InningsSummary balls={balls} />
                  <Scorecard balls={balls} />
                  <Momentum balls={balls} />
                </>
              )}
              {tab === 'comm' && <Commentary balls={balls} ai={ai} />}
              {tab === 'play' && predict}
              {tab === 'chat' && chat}
            </div>
            {wide && (
              <aside aria-label="Fan zone" className="flex min-w-0 flex-col gap-4">
                {ask}
                {tab !== 'play' && predict}
                {chat}
                {admin}
              </aside>
            )}
          </div>
        )}
      </main>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-night pb-[env(safe-area-inset-bottom)] lg:hidden">
        {MOBILE_TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => go(id)}
            className={`flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === id ? 'text-gold' : 'text-muted'}`}
          >
            <Icon className="size-5" />
            {label}
          </button>
        ))}
      </nav>

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} authenticate={authenticate} />
    </>
  );
}
