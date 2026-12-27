# Test report

Run on 27 December 2026. Environment: Windows 11, Node.js 24.21.0, PostgreSQL 18, production build. Every figure below comes from an executed run. The first section covers the live deployment; **all later sections are local measurements**.

## Free-tier AI budget

Deployed 27 December 2026 at 17:59 UTC, to fit Groq's limit of 100 requests and 200,000 tokens a day. Before this, commentary ran at 2 calls a minute around the clock, which uses 100 requests in under an hour.

| Check | Result |
|---|---|
| Migration and restart on Railway | Resumed at 18:00:54 UTC |
| 150 s with no viewer of ours connected | 0 of 62 deliveries got a model line |
| 270 s with one viewer | 3 batches of 32 lines, at +6 s, +128 s and +249 s |
| Ask ("Who is the top scorer?") | Correct; identical to the verified sentence, so it cannot be told whether the model was used |
| Chat message that needs a model verdict | 201, at 18:08 UTC |
| `/api/ai/status` | `ok` |

Checked locally with a stand-in for Groq on the running server: no calls without viewers, one call of 32 deliveries (5,021 prompt characters, 2,500 output tokens at most) once a viewer connected, no second call within the spacing, and the request count kept across a restart.

**Not measured:** tokens used, Groq's remaining quota, the reset window, and a full 24 hours. Requests sent before this deployment are not in the app's count.

## Production AI verification (Groq)

The commentary coverage below was measured **before** the budget above, at 2 calls a minute around the clock. It shows the model and validator working, not what the free tier now sustains.

27 December 2026, 17:31 to 17:45 UTC, after production was switched to `AI_PROVIDER=groq` with `AI_COMMENTARY_RPM=2`. Public endpoints only. `/api/ai/status` reported `ok`.

| Feature | Result on the live site |
|---|---|
| Commentary | Real Groq lines, delivered live over WebSocket (98 updates heard in 220 s) |
| Ask the Match | 4 grounded questions answered in 0.4 to 0.8 s. **One was reworded by Groq** ("Kabir Shah is the top scorer, having made 47 runs off 28 balls."). Three were identical to the verified sentence: either the model returned it unchanged or its rewording was rejected, which cannot be told apart from outside. A weather question was answered "can't answer" without the model |
| Chat moderation | A normal message the local filter cannot judge alone: 201. An insult and a spam message that pass the local filter: both 422 |
| Innings summary | Three highlights, `source: ai` |

The model is assumed to be the default `openai/gpt-oss-20b` (no `AI_MODEL` was listed among the production settings; it cannot be read from outside).

### Why deliveries showed "Auto", and the fix

| Cause | Action |
|---|---|
| Deliveries from before the switch to Groq had expired unprocessed | None: they stay "Auto" |
| The newest deliveries wait up to about 30 s for the next batch (2 calls a minute) | None: by design |
| The validator rejected the word "one", so many singles were discarded (16 of 41 had a line) | "one", "two", "three" accepted when they match the delivery's runs |
| 12 lines per call, every 30 s plus call time, fell just short of 24 deliveries a minute | Batch size raised to 16 |

The same check found a correctness bug: some accepted lines reversed the roles ("Rehan Mirza hits a four off Kabir Shah", with Mirza bowling) or credited a catch to the bowler. The prompt now states the roles, and the validator rejects these. Replayed over 145 lines production had accepted, the new rules reject 17, all of them wrong or reversed. Lines stored before the fix remain in history; the database was not modified.

| After the fix | Before | After |
|---|---|---|
| Processed deliveries with a Groq line | 68 of 111 (61%) | 72 of 73 (99%) |
| Lines failing the role check | about 12% | 0 |
| `seq` across the redeploy | | gap-free |

### Queue, limits and validation

- One durable job per delivery, processed newest first, up to 16 per call, 2 calls a minute. Jobs beyond 240 or older than 10 minutes expire.
- Failed calls use one of three attempts. A 429 uses none and opens the circuit breaker for `Retry-After`; the breaker is shared by commentary, Ask, moderation and summaries.
- App limits: Ask 12 a minute per address, chat 5 per 10 s per user, auth 60 a minute per address.
- Responses are checked for HTTP status, parsed as JSON where requested, and validated against stored facts.

**Not measured:** Groq token use and the account's plan and limits. Sustained operation beyond this window is unverified.

## Production verification (live Railway site)

Site: https://krikbuzz-live-production-b31e8222.up.railway.app

Run on 27 December 2026, about 17:03 to 17:08 UTC, from one Windows PC over the internet, using only public endpoints and the published evaluator account. No database access, resets or admin actions.

### Load test (50 clients, production)

| Measure | Result |
|---|---|
| Deliveries during the run | 22 |
| Clients disconnected for 10 s and reconnected | 10 (4 deliveries committed while away, all replayed) |
| Missing deliveries, duplicates, out-of-order deliveries | **0 on all 50 clients** (each received an exact consecutive run of `seq`) |
| Server publish to client receipt (1002 samples), corrected | p50 135 ms · p95 177 ms · p99 245 ms · max 246 ms |
| Ball record created to client receipt, corrected | p50 146 ms · p95 274 ms · p99 296 ms · max 298 ms |
| The same two, uncorrected | max 723 ms · max 775 ms |
| Verdict | **PASS** (requirement: under 1000 ms) |

The test compares server timestamps with the test PC's clock. That clock was measured 472 to 490 ms ahead of network time (`w32tm /stripchart`), so 477 ms is subtracted. This assumes the host's clock is synchronised. All clients ran on one PC and network.

### Public API and behaviour: 36 of 36 passed

| Area | Checked on the live site |
|---|---|
| Basics | `/api/health`, web app on the same origin, manifest, service worker. HTTP redirects to HTTPS |
| Auth | Signup returns token and user and ignores `role: admin`; evaluator login (fan); wrong password 401 |
| Roles | Predictions, chat and simulate without a token 401; simulate as fan 403 |
| Predictions | Accepted for innings 3 over 19; second attempt 409 `DUPLICATE`; settled (10 runs scored, 10 points) |
| Leaderboard | Evaluator ranked 1 with 10 points; update broadcast over WebSocket |
| Chat | Benign message accepted as 202 (held); abusive 422; 7 at once gave 5 x 422 and 2 x 429; no rejected text visible |
| Ask | No login; `{"answer"}`; five grounded answers; a weather question answered "can't answer" |
| Summary | Three highlights from stored data |
| Google | Enabled; nonce cookie HttpOnly, Secure, SameSite=Strict; invalid token 401 |
| Replay | `since=0` over WebSocket gave seq 1 to 391 with no gaps or duplicates and matched REST; `since=N` returns only newer |
| Simulator | Median 2500 ms between deliveries, maximum 2563 ms, over 391 deliveries |

Not checked live: admin `simulate` returning 201 (no production admin credentials were used), and a successful abuse verdict from Gemini.

The run left in production: one unused fan account (`Verify Bot`), one settled evaluator prediction, and a few rejected or held chat records.

### AI availability on the live site (earlier, with Gemini; superseded)

**Genuine Gemini responses were not available at the time of the check. The app was using deterministic fallbacks.**

| Signal | Observation |
|---|---|
| `GET /api/ai/status` | `degraded` on every sample |
| Commentary | 12 of 391 deliveries had Gemini lines, all within 30 s of the first ball (16:50 UTC). None in the next 16 minutes |
| Ask | 0 answers reworded by the model; all 5 matched the deterministic template exactly |
| Chat moderation | A benign message needing a Gemini verdict was held |
| Innings summary | `source: stats` |

This shows the key and model worked at first and then stopped. Free-tier quota or rate limiting is the likely cause, but it was **not confirmed**: the Railway logs were not available to this check. A local development server using Gemini was also running at the time; if it shares the key, it shares the quota. What held up: balls kept arriving, answers stayed correct, and unjudged chat was held.

### Restart during a redeploy

A later push redeployed the site (17:09 UTC). Observed from public endpoints:

| Check | Result |
|---|---|
| Pause in deliveries | 7.8 s, once |
| Health polls during the redeploy | No failures |
| Sequence numbers across the restart | 1 to 478, no gaps or duplicates |
| Gemini after the restart (circuit breaker reset) | Still unavailable: 0 of the 29 deliveries after it had Gemini lines, status `degraded` |

### Verified manually by the team on the live site

Incognito access, live scoreboard updates, a real Google sign-in, voice input with a real microphone, and Ask the Match responses. The automated check above indicates that Ask responses at the time it ran were the deterministic ones.

## Automated tests (`npm test`)

**6 files, 62 tests, 62 passed.** Integration tests ran against a separate PostgreSQL test database. The suite stood at 53; deployment preparation added two (evaluator account, delivery retention) the production AI fix two more (commentary roles) and the free-tier budget five more (caps, rolling window, settings, viewer gating, persistence).

| Requirement | Covered by |
|---|---|
| Authentication and role enforcement | Signup ignores `role`, no hash exposed, 400/401/409, fan gets 403 on admin route |
| Legal balls, overs, extras, wickets | `rules.test.js` |
| Sequence monotonicity | Two innings and a match restart; two engines writing concurrently |
| Replay ordering | `since` over REST; balls committed during a slow replay; client gap detection |
| Live broadcast latency | Asserts under 1000 ms |
| Prediction locking and duplicates | `LOCKED`, `NOT_OPEN`, `DUPLICATE` |
| Scoring and idempotent settlement | 10 / 3 / 0, second settlement changes nothing, void overs |
| Chat rate limit and abuse | 7 concurrent posts give 5 accepted and 2 × 429; 422 for abuse |
| AI grounding and unavailable data | Invented numbers, names and events rejected; "can't answer" |
| Google sign-in | Valid token; wrong audience, issuer, expiry, signature and unverified email rejected; nonce CSRF and replay; role claims ignored; linking needs the password; admin refused; disabled without a client ID |
| Evaluator account | Seeded as a fan, 403 on the admin route, refused if it names an admin |
| Delivery retention | Only the oldest rows are removed, a floor of 1000 applies, `seq` continues |
| AI provider failure | Retry on 503 and timeout, no retry on 400, circuit open and recovery, 429 cooldown, user priority, chat held while down |

Automated tests use fake LLM providers. Google tokens are signed with a test key and checked by the real `google-auth-library`; only Google's public certificate is replaced.

## Sign-in dialog (headless Edge)

Field errors and focus, password toggle and requirements, Escape, focus containment, guest access, email signup and login passed. With a placeholder client ID, Google's script loaded and rendered the official button with no security-policy errors at 360 px.

**Real Google sign-in:** verified manually by the team, first on localhost and then on the live site. This is not part of the automated run.

## Clean-install deployment check

A fresh clone of the repository, installed with `npm ci`, built with `npm run build` and started with `npm start` in production mode, configured only by environment variables (no `.env` file, no test database), against a **new, empty database**.

| Check | Result |
|---|---|
| Install and production build | Pass. One warning: the main script is 725 kB (213 kB gzipped) |
| Migrations create the database and tables; demo match seeded; simulator starts | Pass |
| Health, web app and API from one origin | Pass |
| Evaluator login on the new database (role fan) | Pass |
| Signup ignores `role`; login returns token and user | Pass |
| `/matches`, `/balls?since=0` from seq 1, WebSocket replay then live, gap-free | Pass |
| Prediction accepted, duplicate 409, leaderboard | Pass |
| Chat accepted, abuse 422, 7 messages at once give exactly 2 x 429 | Pass |
| Ask without login returns `{"answer"}`; simulate 403 for fan, 201 for admin | Pass |
| Google config enabled; invalid Google token 401 | Pass |

**20 of 20 contract checks passed.** A first run passed 18: the script itself was at fault in the other two (chat messages spread over more than 10 s by slow AI moderation, and a fake token too short to pass input validation). Both checks were corrected and the whole set rerun.

## Load test (50 clients)

Run against the clean-install server above.

| Measure | Result |
|---|---|
| Deliveries during the run | 20 |
| Clients disconnected for 10 s and reconnected | 10 (4 deliveries committed while away) |
| Clients with gaps, duplicates or missing deliveries | **0 of 50** |
| Publish to receive (960 samples) | p50 2 ms · p95 5 ms · p99 8 ms · max 9 ms |
| Ball record created to receive (includes the transaction) | p50 5 ms · p95 24 ms · p99 26 ms · max 26 ms |
| Verdict | **PASS** (requirement: under 1000 ms) |

Server and clients ran on the same machine, so these figures exclude internet latency. Run against a deployed server with `npm run load-test -- --url https://…`.

## Browser checks (headless Edge, scripted, test database)

From earlier runs on the same day, before the deployment preparation. That preparation changed no web code.

| Check | Result |
|---|---|
| Live status, score updates, lock countdown | Pass |
| Signup, prediction accepted and settled, leaderboard | Pass |
| Chat, Ask, four navigation tabs | Pass |
| Innings-break card and innings summary | Pass |
| Wicket notification created | Pass |
| Voice input | Pass with a **stand-in** recogniser: checks the wiring only, not a microphone |
| Horizontal overflow at 390 px and 360 px, all five mobile tabs | None |
| Scoreboard after reload with the server stopped | Shown from cache |
| Console errors or warnings | None |

Two small text fixes (tied top scorers, "Balls left" at an innings break) were made after this run; tests and build passed afterwards.

## AI failure behaviour (real Gemini API, deliberately invalid key)

| Check | Result |
|---|---|
| Deliveries | Kept arriving |
| Commentary | Deterministic fallback |
| Ask | 200 with the answer computed from stored data |
| Unverifiable chat message | Held |
| Safe message / abusive message | 201 / 422 |
| Indicator | `/api/ai/status` reported `degraded`; UI showed "AI busy" |

503 and timeout handling were tested with simulated errors, not reproduced against Gemini.

## Live AI checks (valid key)

During the clean-install run Gemini was throttling: the server logged moderation and Ask timeouts and one HTTP 429, the circuit breaker opened, and the UI showed "AI busy". Deliveries and answers from stored data continued.

- Ask answered and the status stayed `ok`.
- Innings summary: verified text returned in 79 ms, AI wording available about 2 s later.
- Earlier run: moderation rejected a hateful message and allowed fair criticism; 16 of 16 commentary lines passed the grounding check.

## Not verified

- `docker build` locally (Docker is not installed on the test machine), and the Railway build logs.
- Groq token use, plan limits, and AI behaviour over a long run.
- A physical phone, and how the operating system displays notifications. (A real microphone was checked by the team on the live site.)
- Admin actions on the live site, and capacity beyond 50 clients.
