import { PrismaClient } from '@prisma/client';
import { createBudget, withBudget } from './ai/budget.js';
import { createCommentaryWorker } from './ai/commentary.js';
import { createProvider } from './ai/provider.js';
import { createResilientProvider } from './ai/resilience.js';
import { loadConfig } from './config.js';
import { runAsLeader } from './engine/leader.js';
import { startClock } from './engine/simulator.js';
import { seed } from './seed.js';
import { createServices } from './server.js';
import { reviewHeld } from './services/chat.js';
import { pruneBalls } from './services/retention.js';

const config = loadConfig();
const prisma = new PrismaClient();
await seed(prisma, config);

const budget = createBudget({ prisma, limits: config.ai.limits });
await budget.load();
const provider = createResilientProvider(withBudget(createProvider(config.ai), budget));
const { server, hub, engine } = createServices({ prisma, config, provider });

const worker = createCommentaryWorker({
  prisma,
  provider,
  rpm: config.ai.commentaryRpm,
  // A small daily budget is spread out, and spent only while someone is watching.
  minIntervalMs: config.ai.limits.commentary < 720 ? 120_000 : 0,
  hasViewers: () => hub.size() > 0,
  publish: (matchId, message) => hub.publish(matchId, message),
});

// The simulator and background jobs run only in the process holding the lock.
const stopLeader = runAsLeader({
  databaseUrl: config.databaseUrl,
  start() {
    const stopClock = config.simulatorEnabled ? startClock(engine, { tickMs: config.tickMs }) : () => {};
    worker.start();
    const review = setInterval(
      () => reviewHeld({ prisma, provider, hub }).catch((e) => console.error('Held review:', e.message)),
      10_000,
    );
    const prune = () =>
      pruneBalls(prisma, 'demo', config.ballRetention).catch((e) => console.error('Ball retention:', e.message));
    prune();
    const retention = setInterval(prune, 10 * 60_000);
    return () => {
      stopClock();
      worker.stop();
      clearInterval(review);
      clearInterval(retention);
    };
  },
});

server.listen(config.port, config.host, () => {
  console.log(`Krikbuzz Live on http://localhost:${config.port} (AI: ${provider.name})`);
});

async function shutdown() {
  stopLeader();
  hub.close();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
