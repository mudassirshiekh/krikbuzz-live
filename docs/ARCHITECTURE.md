# Architecture

```
React SPA ──REST + WebSocket──> Node process (Express 5 + ws, one port)
                                  ├─ Simulator (2.5 s clock) ──> PostgreSQL
                                  │        └─ after commit ──> WebSocket hub
                                  ├─ Commentary worker (async batches) ──> LLM
                                  └─ Moderation / Ask ──> LLM
```

## Data model

| Table | Role |
|---|---|
| `Match` | Sequence counter and the state needed to open and lock predictions |
| `Innings` | Teams, target, final score |
| `Ball` | One row per delivery; also the durable commentary job (`aiStatus`) |
| `Prediction` | Unique per user, match, innings and over |
| `ChatMessage` | Every accepted attempt with its moderation status |
| `User` | bcrypt hash and role (`FAN`, `ADMIN`) |

Scorecards and the leaderboard are computed from `Ball` and `Prediction` rows, so there are no counters to drift.

## Delivery lifecycle

In one transaction: lock the match row → create the next innings if needed → rebuild innings state from stored balls → generate and apply the delivery → insert the ball → settle or void predictions → advance `lastSeq`. After commit the ball is broadcast. Because state is rebuilt from the database, a restarted server resumes mid-over.

Duplicate protection has three layers: a PostgreSQL advisory lock elects one simulator process, the row lock serialises writers, and `(matchId, seq)` is unique.

## Realtime

- A new socket joins the hub **before** history is read. Live messages are buffered during replay, then flushed with anything at or below the last replayed `seq` discarded. The switch to live contains no `await`.
- The hub pings every 5 s, drops sockets that miss three pongs, and drops consumers with more than 4 MB unsent.
- The client ignores old `seq` values, fetches gaps over REST, reconnects with exponential backoff from its last `seq`, and treats 12 s of silence as a dead connection. After reconnecting it reloads the snapshot to recover commentary, leaderboard and chat changes, which carry no `seq`.

## Predictions

`innings` increases forever (match 1 = 1 and 2, match 2 = 3 and 4), so restarts are unambiguous. Only the next unstarted over is open. The engine holds `FOR UPDATE` on the match row and a prediction holds `FOR SHARE`, so a request either commits before the over's first ball or is rejected. Settlement happens in the transaction of the over's last ball and only changes `PENDING` rows. If an innings ends before an over starts, its predictions are void; if it ends mid-over, they settle on the runs scored.

## AI

| Feature | Grounding | When the provider fails |
|---|---|---|
| Commentary | Only that delivery's facts are sent. Output with an unsupported number, player or event is discarded. | Template line stays, labelled "Auto" |
| Ask the Match | Code selects and computes the statistic. The LLM only rephrases it; numbers and names must match. | Verified template sentence |
| Innings summary | Three highlights computed from stored balls, each rephrasing checked | Verified sentences |
| Moderation | Local filter first, then structured JSON verdict | Only clearly safe messages pass; others are held, re-checked, and expire after 5 minutes |

The checks are conservative heuristics: they compare numbers, names and key cricket terms, not full meaning.

Commentary jobs are processed newest first in batches of up to 12 deliveries. The queue is bounded: jobs beyond 240 or older than 10 minutes become `expired`. A batch that fails for a reason other than rate limiting or an open circuit uses one of three attempts. Jobs are marked `unavailable` when no provider is configured.

### Provider resilience (`ai/resilience.js`)

| Mechanism | Behaviour |
|---|---|
| Deadline | Each call has one time budget covering all attempts (moderation 3.5 s, Ask 4 s, commentary 12 s, summary 15 s) |
| Retries | Timeouts, network errors and 500/502/503/504: one retry for user requests, two for background work, exponential backoff with jitter |
| 429 | No retry; circuit opens for `Retry-After` or the cooldown |
| 400/401/403/404 | Treated as configuration errors; circuit opens for 5 minutes |
| Circuit breaker | Opens after 3 failed calls; 30 s cooldown doubling to 5 minutes; a single probe closes it |
| Priority | Background work runs one call at a time, waits while a user request is in flight, and lets user requests probe first |

While the circuit is open, no request leaves the server: commentary and answers use verified text, and unverifiable chat messages are held. The innings summary returns verified text at once and prepares the AI wording in the background.

## Google sign-in

The browser gets a one-time nonce (kept in an HttpOnly, SameSite=Strict cookie) and Google Identity Services returns a signed ID token containing it. The server uses `google-auth-library` to check signature, audience, issuer and expiry, then requires a verified email, a `sub` and a matching unused nonce, which blocks login CSRF and replay. Users are identified by `sub`.

A first-time user becomes a `FAN` with no password. If the email already belongs to a password account, nothing is linked until that password is supplied. Admin accounts can neither link nor sign in with Google, and promoting an account to admin removes its link. Email sign-up does not verify addresses, so someone who registers another person's email first blocks that person's Google sign-in rather than sharing an account.

## Security

Passwords are bcrypt-hashed (cost 11, 72-byte limit). JWTs are HS256 with a 12-hour life; the role is read from the database on every request. Signup ignores any supplied role. Zod validates input, JSON bodies are limited to 10 KB, Helmet sets headers, and authentication, ask and summary endpoints are rate limited. The web client keeps the token in `localStorage`.
