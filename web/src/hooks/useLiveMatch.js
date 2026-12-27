import { useEffect, useRef, useState } from 'react';
import { currentCycle, mergeBalls } from '../../../shared/feed.js';
import { api } from '../lib/api.js';

const MATCH = 'demo';
const SILENCE_MS = 12_000;

/** Live match state: snapshot first, then the WebSocket, with gap recovery and reconnect replay. */
export function useLiveMatch() {
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [loading, setLoading] = useState(true);
  const [event, setEvent] = useState(null);
  // Server delivery interval and when the latest live ball arrived (for the countdown).
  const [clock, setClock] = useState({ tickMs: 2500, seq: 0, at: 0 });
  const feed = useRef({ lastSeq: 0, balls: [] });

  useEffect(() => {
    let ws;
    let retryTimer;
    let silenceTimer;
    let attempts = 0;
    let closed = false;
    let fillingGap = false;

    const apply = (incoming) => {
      const { feed: next, gap, appended } = mergeBalls(feed.current, incoming);
      feed.current = { lastSeq: next.lastSeq, balls: currentCycle(next.balls) };
      if (appended.length) setBalls(feed.current.balls);
      return { gap, appended };
    };

    const fillGap = async () => {
      if (fillingGap) return;
      fillingGap = true;
      setStatus('syncing');
      try {
        apply((await api(`/matches/${MATCH}/balls?since=${feed.current.lastSeq}`)).balls);
        setStatus('live');
      } catch {
        ws?.close(); // reconnect replays from the last good sequence
      } finally {
        fillingGap = false;
      }
    };

    /** Refreshes everything that is not sequence-numbered (and AI commentary text). */
    const refresh = async () => {
      const [snapshot, board, chat] = await Promise.all([
        api(`/matches/${MATCH}`),
        api(`/matches/${MATCH}/leaderboard`),
        api(`/matches/${MATCH}/chat`),
      ]);
      const newest = snapshot.balls.at(-1)?.seq ?? snapshot.match.lastSeq;
      const later = feed.current.balls.filter((b) => b.seq > newest);
      feed.current = {
        lastSeq: later.at(-1)?.seq ?? newest,
        balls: currentCycle([...snapshot.balls, ...later]),
      };
      setBalls(feed.current.balls);
      setLeaderboard(board.leaderboard);
      setMessages(chat.messages);
      if (snapshot.timing) setClock((c) => ({ ...c, tickMs: snapshot.timing.tickMs }));
    };

    const scheduleReconnect = () => {
      if (closed) return;
      setStatus(navigator.onLine ? 'reconnecting' : 'offline');
      const delay = Math.min(10_000, 500 * 2 ** attempts) + Math.random() * 300;
      attempts += 1;
      retryTimer = setTimeout(connect, delay);
    };

    const heard = () => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => ws.close(), SILENCE_MS);
    };

    function connect() {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${protocol}://${location.host}/ws?matchId=${MATCH}&since=${feed.current.lastSeq}`);
      heard();

      ws.onmessage = ({ data }) => {
        heard();
        const message = JSON.parse(data);
        if (message.type === 'ball') {
          const { gap, appended } = apply([message]);
          if (gap) fillGap();
          const ball = appended.at(-1);
          if (message.sentAt && ball) {
            setClock((c) => ({ ...c, seq: ball.seq, at: Date.now() }));
            if (ball.wicket || ball.runsBat === 4 || ball.runsBat === 6 || ball.inningsComplete) setEvent(ball);
          }
        } else if (message.type === 'commentary') {
          const list = feed.current.balls.map((b) =>
            b.seq === message.forSeq ? { ...b, commentary: message.commentary, commentarySource: 'ai' } : b,
          );
          feed.current = { ...feed.current, balls: list };
          setBalls(list);
        } else if (message.type === 'leaderboard') {
          setLeaderboard(message.leaderboard);
        } else if (message.type === 'chat') {
          setMessages((list) =>
            list.some((m) => m.id === message.message.id) ? list : [...list, message.message].slice(-50),
          );
        } else if (message.type === 'synced') {
          const reconnected = attempts > 0;
          attempts = 0;
          setStatus('live');
          // A lower server sequence means the database was reset.
          if (message.lastSeq < feed.current.lastSeq) feed.current = { lastSeq: message.lastSeq, balls: [] };
          if (reconnected) refresh().catch(() => {});
        }
      };
      ws.onclose = () => {
        clearTimeout(silenceTimer);
        scheduleReconnect();
      };
    }

    const goOffline = () => ws?.close();
    const goOnline = () => {
      clearTimeout(retryTimer);
      attempts = Math.max(attempts, 1);
      if (!ws || ws.readyState === WebSocket.CLOSED) connect();
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    (async function start() {
      try {
        await refresh();
        if (closed) return;
        setLoading(false);
        connect();
      } catch {
        if (closed) return;
        setStatus('offline');
        retryTimer = setTimeout(start, 3000);
      }
    })();

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      clearTimeout(silenceTimer);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      ws?.close();
    };
  }, []);

  return { balls, leaderboard, messages, status, loading, event, clock };
}
