# Test report

Run on 27 December 2026. Environment: Windows 11, Node.js 24.21.0, PostgreSQL 18 (local), production build. Every figure below comes from an executed run.

## Automated tests (`npm test`)

**4 files, 40 tests, 40 passed.** Integration tests ran against a separate PostgreSQL test database.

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

Automated tests use fake LLM providers.

## Load test (`npm run load-test`, 50 clients)

| Measure | Result |
|---|---|
| Deliveries during the run | 21 |
| Clients disconnected for 10 s and reconnected | 10 (4 deliveries committed while away) |
| Clients with gaps, duplicates or missing deliveries | **0 of 50** |
| Publish to receive (960 samples) | p50 6 ms · p95 8 ms · p99 10 ms · max 11 ms |
| Ball record created to receive (includes the transaction) | p50 6 ms · p95 33 ms · p99 35 ms · max 35 ms |
| Verdict | **PASS** (requirement: under 1000 ms) |

Server and clients ran on the same machine, so these figures exclude internet latency. Run it again against the deployed URL with `--url`.

## Browser checks (headless Edge, scripted)

- Live status and score updates; signup, prediction and settlement, chat, Ask.
- No horizontal overflow at 360 px and 390 px.
- Server stopped: "Reconnecting". Reload while stopped: cached scoreboard and commentary. Restart: "Live", sequence contiguous over 119 deliveries.
- No installability errors reported by the browser.
- One console warning: the chart reports zero size while its mobile tab is hidden.

## Live AI checks (Gemini, default model)

- Structured moderation allowed fair criticism and rejected a hateful message (about 0.7 to 0.9 s).
- Commentary: 16 of 16 processed deliveries passed the grounding check.
- Ask: one rephrasing accepted; one that dropped figures was rejected in favour of the verified sentence.

## Not verified

- `docker build` and any hosted deployment (Docker is not installed on the test machine).
- The Groq provider against the real service.
- The innings summary reworded by the live model (covered with stored-data text only).
- Notification pop-ups, voice input, and testing on a physical phone.
- Behaviour after free-tier AI quotas are exhausted.
