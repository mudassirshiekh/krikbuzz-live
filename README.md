# Krikbuzz Live

AI-powered real-time cricket match centre with WebSocket streaming, live predictions, fan chat and grounded match intelligence.

A mobile-first web app built around an always-running simulated T20 match: a new delivery every 2.5 seconds, over predictions with a live leaderboard, moderated fan chat, AI commentary and an "Ask the Match" assistant that answers only from stored match data. Built for the India AI Open hackathon. All teams and players are fictional.

**Live site: https://krikbuzz-live-production-b31e8222.up.railway.app**

No login needed to watch. To predict and chat, use the [evaluator login](#evaluator-access).

> **AI on the live site:** Groq free tier (`openai/gpt-oss-20b`), limited to 100 requests and 200,000 tokens a day. **Most commentary lines are therefore deterministic ("Auto")**: model commentary is produced only while someone is watching, within a daily cap, and most requests are reserved for Ask and chat moderation. See [AI limits](#ai-limits-on-the-free-tier).

| Live match centre (desktop) |
|---|
| ![Desktop live view](docs/screenshots/desktop-live.jpg) |

| Live (mobile) | Predictions and leaderboard | Sign in |
|---|---|---|
| ![Mobile live view](docs/screenshots/mobile-live.jpg) | ![Predictions](docs/screenshots/mobile-predictions.jpg) | ![Sign-in dialog](docs/screenshots/sign-in.jpg) |

## Evaluator access

| | |
|---|---|
| Email | `evaluator@krikbuzz.demo` |
| Password | `Krikbuzz-Demo-2026` |
| Role | Fan (not an admin) |

- **No login needed** to watch the match, read the scorecard, commentary, chat and leaderboard, or use Ask the Match. Choose "Continue as Guest".
- Signing in is needed to predict and to chat.
- The account is shared, and each account gets one prediction per over. If someone else has already picked, sign up with any email instead.
- Verified on the live site. Elsewhere, the account exists when `DEMO_EMAIL` and `DEMO_PASSWORD` are set to the values above (see [Deploy to Railway](#deploy-to-railway)). No admin credentials are published.

## Features and status

**Implemented** means the code is in this repository. **Verified** says how it was actually checked; details are in the [test report](docs/TEST_REPORT.md). **Live** means checked on the deployed site.

### Mandatory

| Feature | Implemented | Verified |
|---|---|---|
| M1 Email signup and login, bcrypt, JWT, fan/admin roles | Yes | Automated tests. Live: signup, login, 401/403. Admin actions not exercised live |
| M2 Always-live match: scoring, extras, wickets, innings, restarts, single simulator | Yes | Automated tests. Live: steady 2.5 s deliveries |
| M3 WebSocket live feed, replay, dedupe, heartbeat, gap recovery | Yes | Automated tests. Live: 50-client load test and full replay. Scoreboard updates seen by the team |
| M4 Over predictions, locking, scoring, live leaderboard | Yes | Automated tests. Live: predicted, settled, leaderboard broadcast |
| M5 Fan chat: rate limit, local and AI moderation | Yes | Automated tests. Live: 422, 429, and Groq verdicts allowing and rejecting |
| M6 AI commentary with factual fallback | Yes | Every delivery gets a deterministic line at once. Model lines cover only part of the match on the free tier. Live: batches of 32 about 2 minutes apart while watched |
| M6 Ask the Match, grounded answers | Yes | Automated tests. Live: correct answers; a Groq rewording observed |
| M7 Responsive UI, loading, empty and error states, keyboard access | Yes | Scripted browser at 360 and 390 px. No physical phone or screen reader |

### Additional

| Feature | Implemented | Verified |
|---|---|---|
| Guest browsing | Yes | Scripted browser. Live: incognito access, by the team |
| Google sign-in with safe account linking | Yes | Automated tests (test signing key). Live: real Google sign-in by the team |

### Bonus

| Feature | Implemented | Verified |
|---|---|---|
| AI innings summary with three checked highlights | Yes | Automated tests. Live: Groq wording (`source: ai`) |
| Installable PWA and offline scorecard | Yes | Headless Edge. Live: manifest and service worker served. Not installed on a physical phone |
| Wicket notifications | Yes | Headless Edge (notification created). Operating system display not checked |
| Voice input for Ask | Yes | Live: real microphone, by the team |
| Redis pub/sub across instances | **No** | Not implemented |

## Technology stack

| Layer | Choice |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, Recharts, Lucide |
| Backend | Node.js, Express 5, native WebSocket (`ws`), Zod, Helmet |
| Data | PostgreSQL, Prisma 6 |
| Auth | JWT, bcrypt, Google Identity Services (`google-auth-library`) |
| AI | Gemini or Groq behind one provider interface |
| Tests | Vitest, Supertest, a custom WebSocket load test |
| Packaging | npm workspaces (`server`, `web`, `shared`), Dockerfile |

## Local setup

Requirements: Node.js 20.19 or newer and PostgreSQL 14 or newer.

```bash
npm install
cp .env.example .env      # then fill in the values
npm run db:setup          # creates the database, applies migrations, seeds
npm run dev               # web on http://localhost:5173, API on :4000
```

Production mode on one port:

```bash
npm run build
npm start                 # applies pending migrations, serves http://localhost:4000
```

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string. Percent-encode special characters in the password. |
| `JWT_SECRET` | yes | Random string, at least 32 characters. |
| `TEST_DATABASE_URL` | tests only | A separate database whose name contains `test`. **Tests wipe it.** Never set it in production. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | Admin account created or updated at start. |
| `DEMO_EMAIL`, `DEMO_PASSWORD` | no | Shared fan account created or reset at start. |
| `GOOGLE_CLIENT_ID` | no | OAuth Web client ID (public). Enables "Continue with Google". |
| `AI_PROVIDER` | no | `gemini`, `groq` or `none` (default). |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | with AI | Provider credential. |
| `AI_MODEL` | no | Defaults: `gemini-3.5-flash-lite`, `openai/gpt-oss-20b`. |
| `AI_COMMENTARY_RPM` | no | Commentary calls per minute, fractions allowed (default 0.5, `0` = off). |
| `AI_DAILY_LIMIT` | no | Model requests in any 24 hours (default 90). |
| `AI_DAILY_COMMENTARY`, `AI_DAILY_SUMMARIES` | no | Share of that for commentary (default 24) and innings summaries (default 6). |
| `TRUST_PROXY` | behind a proxy | `true` behind one reverse proxy, such as Railway's. |
| `BALL_RETENTION` | no | Newest deliveries kept (default 100000, minimum 1000, `0` keeps all). |
| `PORT`, `HOST` | no | Default 4000 and `0.0.0.0`. |
| `TICK_MS`, `SIMULATOR_ENABLED` | no | Default 2500 and `true`. |

Without an AI key the app still works: commentary and answers use deterministic text, and chat messages that cannot be judged safely are held.

## AI limits on the free tier

The simulator bowls about 34,000 deliveries a day. A 100-requests-a-day tier cannot write a model line for each, so the app spends requests where people notice them.

| Use | Cap in any 24 hours | How it is spent |
|---|---|---|
| Ask the Match and chat moderation | at least 54 | When a person asks or posts |
| Commentary | 24 | Only while someone is watching, at least 2 minutes apart, newest 32 deliveries per call |
| Innings summary wording | 6 | When a viewer requests a summary |
| Re-checking held chat | 6 | Background |
| **Total** | **90** | 10 left spare below the provider's 100 |

- Every HTTP attempt counts, including retries. The count is stored in the database, so restarts do not reset it. Background calls are not retried.
- 24 commentary calls are about 48 minutes of watched play. A browser tab left open uses them up; Ask and moderation keep their share.
- Tokens are not counted by the app. By estimate the caps keep a full day under 200,000.
- When a share is used up, the app shows verified deterministic text. When all requests are used, `/api/ai/status` reports `degraded`.
- On a paid plan, raise the three limits and `AI_COMMENTARY_RPM`. A commentary cap of 720 or more also removes the 2-minute spacing.

## Google sign-in (optional)

Without `GOOGLE_CLIENT_ID` the button is hidden and email sign-in works as usual.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project.
2. Open **Google Auth Platform**. Under **Branding** set the app name and support email. Under **Audience** choose **External**. While the status is **Testing**, only listed test users can sign in; publish the app to let anyone sign in.
3. Under **Clients**, create a client of type **Web application**.
4. Add these **Authorized JavaScript origins** (no paths, no trailing slash): `http://localhost`, `http://localhost:4000`, `http://localhost:5173` and your `https://<your-app>.up.railway.app`.
5. No redirect URI and no client secret are needed.
6. Put the client ID in `GOOGLE_CLIENT_ID` and restart.

Locally, open the app as `localhost`, not `127.0.0.1` or a LAN address.

## API

JSON over HTTP, `Authorization: Bearer <token>` for protected routes, demo match id `demo`. Full shapes and error codes: [docs/API_CONTRACT.md](docs/API_CONTRACT.md).

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | no | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` | no | `{token,user}`, always a fan |
| `POST /api/auth/login` `{email,password}` | no | `{token,user}` |
| `GET /api/auth/google/config`, `POST /api/auth/google` | no | Google sign-in |
| `GET /api/auth/me` | yes | Current user |
| `GET /api/matches`, `GET /api/matches/:id` | no | Match list and snapshot |
| `GET /api/matches/:id/balls?since=0` | no | `{"balls":[...]}` |
| `GET /api/matches/:id/leaderboard` | no | Prediction standings |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | fan | Predict the next over |
| `GET /api/matches/:id/predictions/me` | yes | Own predictions |
| `GET /api/matches/:id/chat` | no | Recent messages |
| `POST /api/matches/:id/chat` `{text}` | yes | Send a message |
| `POST /api/matches/:id/ask` `{question}` | no | `{"answer":"..."}` |
| `GET /api/matches/:id/summary` | no | Innings highlights |
| `POST /api/matches/:id/simulate` | admin | Force a delivery |
| `GET /api/ai/status` | no | `ok`, `degraded` or `off` |
| WebSocket `/ws?matchId=demo&since=0` | no | Replay, then live deliveries |

## Tests and load test

```bash
npm test                  # unit + integration (integration is skipped without TEST_DATABASE_URL)
npm start                 # in one terminal
npm run load-test         # in another: 50 WebSocket clients
```

### Production measurements

27 December 2026, against the live site, from one Windows PC over the internet:

| Measure | Result |
|---|---|
| Public API contract and behaviour checks | 36 of 36 passed |
| Load test: clients with gaps, duplicates or missing deliveries | 0 of 50 (10 disconnected for 10 s and reconnected) |
| Load test: server publish to client receipt | p50 about 135 ms, max about 246 ms |
| Load test: ball record created to client receipt | p50 about 146 ms, max about 298 ms |
| Full replay from `since=0` | 391 deliveries, seq 1 to 391, no gaps or duplicates |
| Interval between deliveries | median 2500 ms, max 2563 ms |

Latencies are corrected for the test PC's clock, which was 477 ms ahead of network time. Uncorrected maxima were 723 ms and 775 ms, both still under the 1000 ms requirement.

### Local measurements

27 December 2026 (Windows 11, Node.js 24, PostgreSQL 18, client and server on one machine, so no internet latency):

| Measure | Result |
|---|---|
| Automated tests | 62 of 62 passed (6 files) |
| API contract check on a fresh database | 20 of 20 passed |
| Load test: clients with gaps, duplicates or missing deliveries | 0 of 50 (10 disconnected for 10 s and reconnected) |
| Load test: ball record created to client receipt | p50 5 ms, p95 24 ms, max 26 ms |

## Deploy to Railway

One application service and one PostgreSQL service in the same project. Railway builds the `Dockerfile` automatically. These are dashboard settings; this repository has no `railway.json`, which Railway has deprecated for new services.

1. **New Project → Deploy from GitHub repo**, and select this repository.
2. In the same project, **add a PostgreSQL database**.
3. On the application service, set these **Variables**. Generate new secrets; do not reuse local ones.

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (use your database service's name) |
   | `JWT_SECRET` | new: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `TRUST_PROXY` | `true` |
   | `GOOGLE_CLIENT_ID` | your OAuth Web client ID |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | a new, strong, private admin login |
   | `DEMO_EMAIL` | `evaluator@krikbuzz.demo` |
   | `DEMO_PASSWORD` | `Krikbuzz-Demo-2026` |
   | `AI_PROVIDER` | `groq` (used in production; `gemini` also works) |
   | `GROQ_API_KEY` | a key for production |
   | `AI_COMMENTARY_RPM` | `0.5` or lower on a free tier (see [AI limits](#ai-limits-on-the-free-tier)) |

   Do not set `TEST_DATABASE_URL`. Leave `PORT` unset: Railway provides it.
4. **Settings → Networking → Generate Domain.** If it asks for a target port and the site then returns 502, set `PORT=4000` and use target port 4000.
5. **Settings → Deploy:** healthcheck path `/api/health`, **1 replica**, and **Serverless (app sleeping) off** so the match never stops. Keep the app and database in one region.
6. Add `https://<your-domain>` to the Google client's **Authorized JavaScript origins**, and publish the Google app.
7. Check it: open `/api/health`, sign in with the evaluator account, then run `npm run load-test -- --url https://<your-domain>`.

Each start runs `prisma migrate deploy`, which only applies pending migrations and never resets data. A new database gets the tables, the demo match and the accounts above, and the match starts at once.

**Database growth:** about 0.5 KB per delivery (measured), about 19 MB a day if unbounded. The default retention of 100,000 deliveries caps the ball table near 55 MB (about three days of play). Predictions, chat messages and users grow with use and are not pruned.

### Other hosts

```bash
docker build -t krikbuzz-live .
docker run -p 4000:4000 --env-file .env -e TRUST_PROXY=true krikbuzz-live
```

Docker reads `--env-file` values literally, so remove surrounding quotes and point `DATABASE_URL` at a host the container can reach. Run one instance on a host that keeps the process running and supports WebSockets.

## AI usage log

| Tool | Used for | Notes |
|---|---|---|
| **Claude Code** (Anthropic, Claude Sonnet 5.6) | Development | Drafted the execution plan, wrote most of the code, tests, load test and documentation, ran the builds, tests and scripted browser checks, and did the deployment preparation and secret audit, working from the team's prompts. Commits carry its co-author line. |
| **The team** | Direction and acceptance | Set the requirements, approved the plan, supplied credentials, reviewed and approved the UI, and verified Google sign-in by hand. |
| **ChatGPT** (OpenAI) | Planning and review | Used by the team outside this repository. |
| **Groq** (`openai/gpt-oss-20b`) | Runtime feature in production | Commentary lines, chat moderation, and rewording of Ask answers and innings highlights. |
| **Gemini** (`gemini-3.5-flash-lite`) | Runtime feature during development | Used for the same tasks locally and on the first deployment, then replaced by Groq after it stopped answering. |

At runtime the model never computes a statistic. Code does, and model output is checked against the verified facts before it is shown; otherwise deterministic text is used. These checks are heuristics, not a proof of correctness.

## Known limitations

- Single instance. Live fan-out and rate limits are in process memory.
- Capacity is only measured with 50 clients from one machine. See [scaling](ARCHITECTURE.md#scaling-to-100000-concurrent-fans).
- **AI is rationed.** On the free tier most deliveries keep the deterministic line, and Ask and moderation share at least 54 requests a day among all visitors. One busy visitor can use them up; Ask then answers from verified text and unclear chat messages are held.
- The app counts only its own requests since this limit was deployed. If the provider refuses first, the app falls back the same way.
- A model line replaces "Auto" only after its batch returns, and deliveries from periods without AI stay "Auto".
- Groq commentary is accurate but plain, and repeats sentence patterns. The checks compare numbers, names, events and roles, not full meaning.
- There is no overall daily cap on AI calls, only per-minute and per-user limits.
- After retention removes old deliveries, `since=0` starts at the oldest one kept.
- Email signup does not verify addresses.
- Cricket rules are simplified: no powerplay, super over, injuries or DRS.
- Notifications need the page to be open; there is no server push.
- The Docker image has not been built locally (Docker was not installed). The Railway deployment is live; its build logs were not inspected.
- Admin `simulate` was not exercised on the live site.
- `npm audit` reports 4 high-severity advisories in the Prisma CLI's dependencies (`deepmerge-ts`, `effect`), not in request handling. The fix is a major upgrade to Prisma 8, deferred.

## Documentation

- [Architecture](ARCHITECTURE.md)
- [API contract](docs/API_CONTRACT.md)
- [Demo guide](docs/DEMO_GUIDE.md)
- [Test report](docs/TEST_REPORT.md)
