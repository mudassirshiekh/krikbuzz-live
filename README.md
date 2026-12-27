# Krikbuzz Live

A mobile-first, real-time cricket match centre with an always-running simulated T20 match, over predictions, moderated fan chat, AI commentary and a grounded "Ask the Match" assistant.

**Stack:** React 19, Vite, Tailwind CSS, Recharts · Node.js, Express 5, `ws` · PostgreSQL, Prisma 6 · Gemini or Groq · Vitest, Supertest.

## Quick start

Requirements: Node.js 20.19 or newer and PostgreSQL 14 or newer.

```bash
npm install
cp .env.example .env      # then fill in the values
npm run db:setup          # creates the database, applies migrations, seeds
npm run dev               # web on http://localhost:5173, API on :4000
```

## Production

```bash
npm run build
npm start                 # migrations + server on http://localhost:4000
```

The server serves the built web app, the REST API and the WebSocket from one port.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string. Percent-encode special characters in the password. |
| `TEST_DATABASE_URL` | for tests | Separate database whose name contains `test`. Its data is wiped by tests. |
| `JWT_SECRET` | yes | At least 32 characters. |
| `GOOGLE_CLIENT_ID` | no | OAuth Web client ID (public). Enables "Continue with Google". |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | Admin account created or updated at start. |
| `AI_PROVIDER` | no | `gemini`, `groq` or `none` (default). |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | with AI | Provider credential. |
| `AI_MODEL` | no | Defaults: `gemini-3.5-flash-lite`, `openai/gpt-oss-20b`. |
| `AI_COMMENTARY_RPM` | no | Commentary batch calls per minute (default 6). |
| `PORT`, `TICK_MS`, `SIMULATOR_ENABLED` | no | 4000, 2500, true. |
| `TRUST_PROXY` | no | Set `true` behind a reverse proxy so rate limits see real client addresses. |

Without an AI key everything still works: commentary and answers use deterministic text, and chat messages that cannot be judged safely are held.

The same fallbacks apply when the provider is failing: calls are retried within a time limit and then paused by a circuit breaker, live deliveries are never delayed, and the UI shows an "AI busy" indicator.

## Google sign-in (optional)

Without `GOOGLE_CLIENT_ID` the button is hidden and email sign-in works as usual.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project.
2. Open **Google Auth Platform**. Under **Branding** set the app name and support email. Under **Audience** choose **External**. While the status is **Testing**, add each tester's Google address; publish the app to let anyone sign in.
3. Under **Clients**, create a client of type **Web application**.
4. Add these **Authorized JavaScript origins** (no paths, no trailing slash):
   - `http://localhost`
   - `http://localhost:4000` (production build)
   - `http://localhost:5173` (`npm run dev`)
   - `https://<your-app>.up.railway.app` (your final Railway domain)
5. No redirect URI and no client secret are needed.
6. Put the client ID in `GOOGLE_CLIENT_ID` and restart. On Railway set the same variable, plus `TRUST_PROXY=true` so the sign-in cookie is marked `Secure`.

Open the app as `localhost`, not `127.0.0.1` or a LAN address, which Google will refuse.

## Tests and load test

```bash
npm test                  # unit + integration (integration is skipped without TEST_DATABASE_URL)
npm start                 # in one terminal
npm run load-test         # in another: 50 WebSocket clients, latency and replay check
```

Measured results are in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Deployment

```bash
docker build -t krikbuzz-live .
docker run -p 4000:4000 --env-file .env -e TRUST_PROXY=true krikbuzz-live
```

- Docker reads `--env-file` values literally: remove the surrounding quotes there, and point `DATABASE_URL` at a host the container can reach (not `localhost`).
- Use a host that keeps a process running and supports WebSockets. Hosts that sleep when idle stop the match.
- Run **one instance**. A database lock prevents duplicate deliveries if two overlap, but live fan-out is in-process.
- Terminate TLS at the platform; the client switches to `wss://` automatically.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API contract](docs/API_CONTRACT.md)
- [Demo guide](docs/DEMO_GUIDE.md)
- [Test report](docs/TEST_REPORT.md)

## Known limitations

- Single instance; cross-instance broadcasting (Redis pub/sub) is not implemented.
- Cricket rules are simplified: no powerplay, super over, injuries or DRS.
- Notifications need the page to be open; there is no server push.
- All teams and players are fictional.
