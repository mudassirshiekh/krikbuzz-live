// Wires the application together. Used by index.js and by the integration tests.
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { createEngine } from './engine/simulator.js';
import { createProvider } from './ai/provider.js';
import { createResilientProvider } from './ai/resilience.js';
import { createHub } from './realtime/hub.js';
import { createGoogleVerifier } from './services/google.js';
import { ballMessage } from './realtime/messages.js';
import { fetchBalls, getLastSeq } from './services/matches.js';
import { getLeaderboard } from './services/predictions.js';

export function createServices({
  prisma,
  config,
  provider = createResilientProvider(createProvider(config.ai)),
  rng,
  googleVerifier = config.googleClientId && createGoogleVerifier({ clientId: config.googleClientId }),
}) {
  const matchId = 'demo';
  const hub = createHub({
    getLastSeq: (id) => getLastSeq(prisma, id),
    fetchBalls: (id, since, limit) => fetchBalls(prisma, id, since, limit),
  });

  const publishLeaderboard = async () => {
    try {
      const leaderboard = await getLeaderboard(prisma, matchId);
      hub.publish(matchId, { type: 'leaderboard', matchId, leaderboard });
    } catch (error) {
      console.error('Leaderboard broadcast failed:', error.message);
    }
  };

  const engine = createEngine({
    prisma,
    matchId,
    rng,
    onBall: (ball, { settled }) => {
      hub.publish(matchId, { ...ballMessage(ball), sentAt: Date.now() });
      if (settled) publishLeaderboard();
    },
  });

  const app = createApp({ prisma, hub, engine, provider, config, googleVerifier });
  const server = createServer(app);
  hub.attach(server);

  return { app, server, hub, engine, provider };
}
