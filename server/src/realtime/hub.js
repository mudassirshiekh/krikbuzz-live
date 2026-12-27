// Match-scoped WebSocket fan-out with race-free replay.
import { WebSocketServer } from 'ws';

const OPEN = 1;
const PAGE = 500;
const MAX_BUFFERED = 4 * 1024 * 1024;

/**
 * @param getLastSeq (matchId) => number | null when the match does not exist
 * @param fetchBalls (matchId, afterSeq, limit) => ball messages ordered by seq
 */
export function createHub({ getLastSeq, fetchBalls, heartbeatMs = 5000 }) {
  const clients = new Set();

  function send(client, message) {
    const { ws } = client;
    if (ws.readyState !== OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate(); // slow consumer
    ws.send(JSON.stringify(message));
  }

  function deliver(client, message) {
    if (message.type === 'ball') {
      if (message.seq <= client.lastSeq) return;
      client.lastSeq = message.seq;
    }
    send(client, message);
  }

  async function subscribe(ws, matchId, since) {
    const client = { ws, matchId, lastSeq: since, live: false, buffer: [], missed: 0 };
    ws.on('close', () => clients.delete(client));
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => {
      client.missed = 0;
    });
    // Join before reading history: anything committed meanwhile is buffered, not lost.
    clients.add(client);

    try {
      const latest = await getLastSeq(matchId);
      if (latest === null) return ws.close(4004, 'Unknown match');
      client.lastSeq = Math.min(since, latest);

      while (ws.readyState === OPEN) {
        const page = await fetchBalls(matchId, client.lastSeq, PAGE);
        page.forEach((ball) => deliver(client, ball));
        if (page.length < PAGE) break;
        while (ws.bufferedAmount > MAX_BUFFERED / 4 && ws.readyState === OPEN) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }

      // No await from here on, so switching to live delivery is atomic.
      client.live = true;
      client.buffer.splice(0).forEach((message) => deliver(client, message));
      send(client, { type: 'synced', matchId, lastSeq: client.lastSeq });
    } catch (error) {
      console.error('Replay failed:', error.message);
      ws.close(1011, 'Replay failed');
    }
  }

  function publish(matchId, message) {
    for (const client of clients) {
      if (client.matchId !== matchId) continue;
      if (client.live) deliver(client, message);
      else client.buffer.push(message);
    }
  }

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (client.missed >= 3) {
        client.ws.terminate();
        clients.delete(client);
        continue;
      }
      client.missed += 1;
      client.ws.ping();
      send(client, { type: 'ping' });
    }
  }, heartbeatMs);
  heartbeat.unref();

  function attach(server) {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => {
        const since = Number(url.searchParams.get('since') ?? 0);
        subscribe(
          ws,
          url.searchParams.get('matchId') ?? 'demo',
          Number.isInteger(since) && since > 0 ? since : 0,
        );
      });
    });
    return wss;
  }

  function close() {
    clearInterval(heartbeat);
    for (const client of clients) client.ws.terminate();
    clients.clear();
  }

  return { attach, subscribe, publish, close, size: () => clients.size };
}
