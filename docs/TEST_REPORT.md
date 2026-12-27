# Test report

Run on 27 December 2026. Environment: Windows 11, Node.js 24.21.0, PostgreSQL 18 (local), production build. Every figure below comes from an executed run.

## Automated tests (`npm test`)

**5 files, 53 tests, 53 passed.** Integration tests ran against a separate PostgreSQL test database.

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
| AI provider failure | Retry on 503 and timeout, no retry on 400, circuit open and recovery, 429 cooldown, user priority, chat held while down |

Automated tests use fake LLM providers. Google tokens are signed with a test key and checked by the real `google-auth-library`; only Google's public certificate is replaced.

## Sign-in dialog (headless Edge)

Field errors and focus, password toggle and requirements, Escape, focus containment, guest access, email signup and login passed. With a placeholder client ID, Google's script loaded and rendered the official button with no security-policy errors at 360 px.

**A real Google sign-in has not been performed:** no client ID was configured.

## Load test (50 clients)

| Measure | Result |
|---|---|
| Deliveries during the run | 20 |
| Clients disconnected for 10 s and reconnected | 10 (4 deliveries committed while away) |
| Clients with gaps, duplicates or missing deliveries | **0 of 50** |
| Publish to receive (960 samples) | p95 1 ms · p99 3 ms · max 5 ms |
| Ball record created to receive (includes the transaction) | p50 2 ms · p95 41 ms · p99 43 ms · max 44 ms |
| Verdict | **PASS** (requirement: under 1000 ms) |

Server and clients ran on the same machine, so these figures exclude internet latency. Publish-to-receive is below the clock precision between two processes (the measured p50 was -2 ms), so use the record-to-receive row. Run against a deployed server with `npm run load-test -- --url https://…`.

## Browser checks (headless Edge, scripted, test database)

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

- Ask answered and the status stayed `ok`.
- Innings summary: verified text returned in 79 ms, AI wording available about 2 s later.
- Earlier run: moderation rejected a hateful message and allowed fair criticism; 16 of 16 commentary lines passed the grounding check.

## Not verified

- `docker build` and any hosted deployment (Docker is not installed on the test machine).
- The Groq provider against the real service.
- A physical phone, a real microphone, and how the operating system displays notifications.
- Behaviour over a long run that exhausts free-tier AI quota.
