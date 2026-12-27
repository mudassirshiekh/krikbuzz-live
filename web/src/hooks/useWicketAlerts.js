import { useEffect, useState } from 'react';

const KEY = 'krikbuzz.alerts';
const supported = 'Notification' in window && 'serviceWorker' in navigator;

/** Optional system notification for each live wicket. */
export function useWicketAlerts(event) {
  const [enabled, setEnabled] = useState(
    () => supported && localStorage.getItem(KEY) === 'on' && Notification.permission === 'granted',
  );

  useEffect(() => {
    if (!enabled || !event?.wicket) return;
    navigator.serviceWorker.ready.then((registration) =>
      registration.showNotification('Wicket!', {
        body: `${event.dismissed} is out. ${event.battingTeam} ${event.score}/${event.wickets}`,
        icon: '/favicon.svg',
        tag: 'wicket',
      }),
    );
  }, [event, enabled]);

  const toggle = async () => {
    const next = !enabled && (await Notification.requestPermission()) === 'granted';
    localStorage.setItem(KEY, next ? 'on' : 'off');
    setEnabled(next);
  };

  return { supported, enabled, toggle };
}
