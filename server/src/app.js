import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { HttpError } from './lib/http.js';
import { authMiddleware } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

export function createApp({ prisma, hub, engine, provider, config, googleVerifier }) {
  const app = express();
  const auth = authMiddleware(prisma, config.jwtSecret);

  if (config.trustProxy) app.set('trust proxy', 1);
  // Do not force HTTPS upgrades: the app is also opened over plain HTTP on a LAN.
  // Google Identity Services needs its script and frame, a popup and the page origin.
  const google = Boolean(config.googleClientId);
  const gsi = 'https://accounts.google.com/gsi/';
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          upgradeInsecureRequests: null,
          ...(google && { scriptSrc: ["'self'", `${gsi}client`], frameSrc: [gsi], connectSrc: ["'self'", gsi] }),
        },
      },
      ...(google && {
        crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      }),
    }),
  );
  // Google's guidance for testing on http://localhost.
  app.use((req, res, next) => {
    if (google && req.hostname === 'localhost') res.set('Referrer-Policy', 'no-referrer-when-downgrade');
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/ai/status', (_req, res) =>
    res.json({ ai: provider.state?.() ?? (provider.available ? 'ok' : 'off') }),
  );
  app.use('/api/auth', authRoutes({ prisma, config, auth, googleVerifier }));
  app.use('/api/matches', matchRoutes({ prisma, hub, engine, provider, auth, tickMs: config.tickMs ?? 2500 }));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found', 'NOT_FOUND');
  });

  if (existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile('index.html', { root: WEB_DIST }) : next()));
  }

  app.use((error, _req, res, _next) => {
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({
      error: status >= 500 ? 'Something went wrong' : error.message,
      ...(error.code && status < 500 && { code: error.code }),
    });
  });

  return app;
}
