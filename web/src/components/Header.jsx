import { Bell, BellOff, LogIn, LogOut } from 'lucide-react';

const STATUS = {
  live: ['Live', 'bg-live text-live'],
  syncing: ['Catching up', 'bg-amber-400 text-amber-300'],
  connecting: ['Connecting', 'bg-amber-400 text-amber-300'],
  reconnecting: ['Reconnecting', 'bg-amber-400 text-amber-300'],
  offline: ['Offline', 'bg-danger text-danger'],
};

export default function Header({ tabs, tab, onTab, status, alerts, user, onSignIn, onLogout }) {
  const [label, color] = STATUS[status];
  const [dot, text] = color.split(' ');

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-night/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <img src="/favicon.svg" alt="" className="size-8 max-[399px]:hidden" />
        <h1 className="score-digits whitespace-nowrap text-2xl uppercase tracking-wide">
          Krikbuzz <span className="text-gold">Live</span>
        </h1>
        <nav aria-label="Match" className="ml-6 hidden h-full lg:flex">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => onTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`cursor-pointer border-b-2 px-4 text-sm font-semibold ${tab === id ? 'border-gold text-white' : 'border-transparent text-muted hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <span role="status" className={`ml-auto flex items-center gap-2 text-sm font-medium ${text}`}>
          <span className={`size-2.5 rounded-full ${dot} ${status === 'live' ? '' : 'animate-pulse'}`} />
          {label}
        </span>
        {alerts.supported && (
          <button
            className="btn-ghost !px-3"
            onClick={alerts.toggle}
            aria-pressed={alerts.enabled}
            aria-label="Wicket notifications"
            title="Wicket notifications"
          >
            {alerts.enabled ? <Bell className="size-4 text-live" /> : <BellOff className="size-4" />}
          </button>
        )}
        {user ? (
          <button className="btn-ghost" onClick={onLogout} aria-label={`Sign out ${user.name}`}>
            <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
            <LogOut className="size-4" />
          </button>
        ) : (
          <button className="btn-primary whitespace-nowrap" onClick={onSignIn}>
            <LogIn className="hidden size-4 sm:block" /> Sign in
          </button>
        )}
      </div>
    </header>
  );
}
