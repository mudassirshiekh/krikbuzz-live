import { Activity, MessageCircle, Sparkles, Table2, Trophy, Zap } from 'lucide-react';
import { useState } from 'react';
import Ask from './components/Ask.jsx';
import AuthDialog from './components/AuthDialog.jsx';
import Chat from './components/Chat.jsx';
import Commentary from './components/Commentary.jsx';
import Header from './components/Header.jsx';
import InningsSummary from './components/InningsSummary.jsx';
import { Leaderboard, Predictions } from './components/Predictions.jsx';
import RunRateChart from './components/RunRateChart.jsx';
import ScoreHero, { EventFlash, RecentBalls } from './components/ScoreHero.jsx';
import Scorecard from './components/Scorecard.jsx';
import { useAuth } from './hooks/useAuth.js';
import { useLiveMatch } from './hooks/useLiveMatch.js';
import { useWicketAlerts } from './hooks/useWicketAlerts.js';
import { api } from './lib/api.js';

const TABS = [
  ['live', 'Live', Activity],
  ['card', 'Scorecard', Table2],
  ['play', 'Predict', Trophy],
  ['chat', 'Chat', MessageCircle],
  ['ask', 'Ask', Sparkles],
];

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
        <Zap className="size-4 text-amber-300" /> Admin: bowl now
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
  const { balls, leaderboard, messages, status, loading, event } = useLiveMatch();
  const { token, user, authenticate, logout } = useAuth();
  const alerts = useWicketAlerts(event);
  const [tab, setTab] = useState('live');
  const [authOpen, setAuthOpen] = useState(false);
  const signIn = () => setAuthOpen(true);

  // Phones show one tab at a time; large screens show everything.
  const on = (name) => (tab === name ? 'contents' : 'hidden lg:contents');

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-electric focus:p-3">
        Skip to content
      </a>
      <Header status={status} alerts={alerts} user={user} onSignIn={signIn} onLogout={logout} />
      <EventFlash event={event} />

      <main id="main" className="mx-auto max-w-7xl px-3 pb-24 pt-4 sm:px-4 lg:pb-8">
        {loading ? (
          <div aria-busy="true" aria-label="Loading match" className="grid gap-4 lg:grid-cols-3">
            <div className="skeleton h-72 lg:col-span-2" />
            <div className="skeleton h-72" />
            <div className="skeleton h-48 lg:col-span-2" />
            <div className="skeleton h-48" />
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <div className={on('live')}>
                <ScoreHero balls={balls} />
                <RecentBalls balls={balls} />
                <Commentary balls={balls} />
                <RunRateChart balls={balls} />
              </div>
              <div className={on('card')}>
                <Scorecard balls={balls} />
                <InningsSummary balls={balls} />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <div className={on('play')}>
                <Predictions lastBall={balls.at(-1)} leaderboard={leaderboard} token={token} user={user} onSignIn={signIn} />
                <Leaderboard rows={leaderboard} userId={user?.id} />
              </div>
              <div className={on('chat')}>
                <Chat messages={messages} token={token} userId={user?.id} onSignIn={signIn} />
              </div>
              <div className={on('ask')}>
                <Ask />
              </div>
              {user?.role === 'admin' && (
                <div className={on('live')}>
                  <AdminControls token={token} />
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => {
              setTab(id);
              window.scrollTo(0, 0);
            }}
            className={`flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium ${tab === id ? 'text-live' : 'text-muted'}`}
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
