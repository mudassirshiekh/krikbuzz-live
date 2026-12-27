# Architecture

One Node.js process serves the web app, the REST API and the WebSocket on one port, runs the match simulator and works through AI jobs. PostgreSQL is the only store.

## System overview

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(installable PWA)"]
  end
  subgraph Node["Node.js process (one replica)"]
    API["Express REST API"]
    HUB["WebSocket hub<br/>replay + fan-out"]
    SIM["Simulator<br/>2.5 s clock"]
    WORK["Commentary worker<br/>async batches"]
    AI["Resilient AI provider<br/>timeouts, retries, breaker"]
  end
  DB[("PostgreSQL")]
  LLM["Gemini or Groq"]
  GOOGLE["Google Identity"]

  SPA -- "HTTPS JSON" --> API
  SPA <-- "wss /ws" --> HUB
  SPA -- "sign-in" --> GOOGLE
  API -- "verify ID token keys" --> GOOGLE
  API --> DB
  HUB -- "replay" --> DB
  SIM -- "1 transaction per ball" --> DB
  SIM -- "after commit" --> HUB
  WORK -- "pending jobs" --> DB
  WORK -- "commentary updates" --> HUB
  WORK --> AI
  API -- "moderation, Ask, summary" --> AI
  AI --> LLM
```

`shared/cricket.js` holds all cricket calculations and is used by both server and client.

## Database model and constraints

```mermaid
erDiagram
  User ||--o{ Prediction : makes
  User ||--o{ ChatMessage : writes
  Match ||--o{ Innings : "logical (matchId)"
  Match ||--o{ Ball : "logical (matchId)"

  User {
    string id PK
    string email UK
    string passwordHash "null for Google-only"
    string googleSub UK "nullable"
    enum role "FAN or ADMIN"
  }
  Match {
    string id PK
    int lastSeq "only increases"
    int inningsNo "global innings counter"
    int startedOver
    boolean inningsComplete
  }
  Innings {
    string matchId PK
    int inningsNo PK
    int cycle
    int target "nullable"
    int finalScore "nullable"
  }
  Ball {
    int id PK
    string matchId "unique with seq"
    int seq "unique with matchId"
    int inningsNo
    int over
    boolean legal
    string commentary
    string aiStatus "durable job state"
  }
  Prediction {
    int id PK
    string userId FK
    int inningsNo
    int over
    string bucket
    string status "PENDING, SETTLED, VOID"
    int points "nullable"
  }
  ChatMessage {
    int id PK
    string userId FK
    string text
    string status "PENDING, VISIBLE, HELD, REJECTED"
  }
```

| Constraint or index | Guarantees |
|---|---|
| `Ball` unique `(matchId, seq)` | No duplicate sequence number |
| `Prediction` unique `(userId, matchId, inningsNo, over)` | One prediction per user per over |
| `User` unique `email`, unique `googleSub` | One account per address and per Google identity |
| `Innings` primary key `(matchId, inningsNo)` | One record per innings |
| Indexes on `Ball` and `Prediction` by over, `ChatMessage` by user and time | Settlement, scorecard and rate-limit queries |

`User` relations are foreign keys with cascade delete. `matchId` on the other tables is a logical reference without a foreign key. Scorecards and the leaderboard are computed from `Ball` and `Prediction` rows, so there are no counters to drift.

## Cricket simulator lifecycle

```mermaid
flowchart TD
  T["Clock tick (drift corrected)"] --> L["BEGIN; lock Match row FOR UPDATE"]
  L --> N{"No innings yet, or<br/>last one complete?"}
  N -- yes --> C["Create next innings<br/>(2nd innings gets a target;<br/>after two, a new match starts)"]
  N -- no --> R
  C --> R["Rebuild innings state from stored balls"]
  R --> G["Generate and apply one delivery"]
  G --> I["Insert Ball with seq = lastSeq + 1"]
  I --> S["Settle or void predictions"]
  S --> U["Update Match; COMMIT"]
  U --> B["Broadcast to WebSocket clients"]
  B --> T
```

- State is rebuilt from the database on every ball, so a restarted server resumes mid-over.
- Duplicate protection has three layers: a PostgreSQL advisory lock elects one simulator process, the row lock serialises writers, and `(matchId, seq)` is unique.
- Admin `simulate` uses the same queue and transaction as the clock.
- `seq` and `innings` never reset. Match 1 is innings 1 and 2, match 2 is innings 3 and 4.
- The elected process also removes deliveries older than the newest `BALL_RETENTION` (default 100,000). The counter lives on `Match`, so numbers are never reused.

## WebSocket reconnect, ordering and replay

```mermaid
sequenceDiagram
  participant C as Client
  participant H as Hub
  participant D as PostgreSQL
  participant S as Simulator
  C->>H: connect /ws?since=41
  H->>H: register client, start buffering
  H->>D: read balls with seq > 41 (pages of 500)
  S->>D: commit seq 44
  S->>H: publish seq 44
  H->>H: client not live yet, buffer it
  D-->>H: 42, 43, 44
  H-->>C: 42, 43, 44
  H->>H: flush buffer, drop seq <= 44, go live (no await)
  H-->>C: synced, lastSeq 44
  S->>H: publish seq 45
  H-->>C: 45
  Note over C: connection lost
  C->>H: reconnect with since=45 (exponential backoff)
  H-->>C: every ball after 45, then live
```

**Server.** The socket joins before history is read, so nothing committed during replay is lost. Publish order equals `seq` order because ticks are queued. The hub pings every 5 s, drops sockets that miss three pongs, pauses replay when a socket has more than 1 MB unsent and drops one above 4 MB.

**Client.** It ignores `seq` values it already has, fetches a gap over `GET /balls?since=`, reconnects from its last `seq`, and treats 12 s of silence as a dead connection. After reconnecting it reloads the snapshot to recover commentary, leaderboard and chat changes, which carry no `seq`.

## Prediction locking and settlement

- Only the next unstarted over is open, so fans can predict while the current over is in progress.
- The engine holds `FOR UPDATE` on the match row and a prediction request holds `FOR SHARE`. A request therefore either commits before the over's first delivery, or sees that the over has started and is rejected (`LOCKED`).
- Settlement runs inside the transaction of the over's last delivery and only changes `PENDING` rows, so it cannot award points twice.
- Scoring: 10 for the right bucket (`0-5`, `6-10`, `11+`), 3 for an adjacent one, otherwise 0.
- If an innings ends before an over starts, its predictions are void. If it ends mid-over, they settle on the runs scored.

## AI grounding, moderation and fallback

| Feature | Grounding | When the provider fails |
|---|---|---|
| Commentary | Only that delivery's facts are sent. Output with an unsupported number, player or event, or with bowler and batter swapped, is discarded. | Template line stays, labelled "Auto" |
| Ask the Match | Code selects and computes the statistic. The model only rewords it; numbers and names must match. Unknown questions get "can't answer". | Verified template sentence |
| Innings summary | Three highlights computed from stored balls, each rewording checked | Verified sentences |
| Moderation | Local filter first, then a structured JSON verdict | Only clearly safe messages pass. Others are held, re-checked, and expire after 5 minutes |

The checks compare numbers, names and key cricket terms, not full meaning.

**Balls never wait for AI.** Commentary jobs are rows in `Ball`, one per delivery, processed after broadcast, newest first, up to 32 per call, and only while a viewer is connected. The queue is bounded: jobs beyond 240 or older than 10 minutes expire and keep the template line.

**Requests are budgeted** (`ai/budget.js`). Each HTTP attempt is recorded in `AiRequest` and counted over a rolling 24 hours: 90 in total, of which commentary may use 24, innings summaries 6 and held-chat re-checks 6, so Ask and moderation keep at least 54. A spent budget is not treated as a provider failure.

| Resilience mechanism | Behaviour |
|---|---|
| Deadline | One time budget per call (moderation 3.5 s, Ask 4 s, commentary 12 s, summary 15 s) |
| Retries | User requests only: one retry for timeouts, network errors and 500/502/503/504. Background calls are not retried |
| 429 | No retry; the circuit opens for `Retry-After` or the cooldown |
| 400/401/403/404 | Treated as configuration errors; the circuit opens for 5 minutes |
| Circuit breaker | Opens after 3 failed calls; 30 s cooldown doubling to 5 minutes; one probe closes it |
| Priority | User requests go ahead of background commentary |

## Authentication and security

- Passwords are bcrypt-hashed (cost 11, 72-byte limit). JWTs are HS256 with a 12-hour life, and the role is read from the database on each request. Signup ignores any supplied role.
- Google sign-in verifies signature, audience, issuer and expiry, requires a verified email and a one-time nonce (HttpOnly, SameSite=Strict cookie), and identifies users by `sub`. An existing password account is linked only after its password is given. Admins cannot use Google.
- Zod validates input, JSON bodies are limited to 10 KB, Helmet sets headers, and auth, Ask and summary endpoints are rate limited.
- The shared evaluator account is always a fan. Startup refuses to use an admin account for it.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One process for API, sockets and simulator | Simple to run; publish order is trivial | One event loop to share; no horizontal scaling |
| Rebuild innings state from rows on each ball | No in-memory state to lose | An extra read of up to about 150 rows every 2.5 s |
| Settle predictions in the delivery transaction | Exactly once, no job system | A very large over would delay the ball |
| Leaderboard computed by aggregation | Cannot drift | Cost grows with prediction history |
| In-memory rate limits | No extra service | Reset on restart; not shared between instances |
| Commentary only while watched, capped per day | Fits a free AI tier; Ask and moderation stay available | Most deliveries keep the template line |
| Native `ws` | Small, explicit protocol | Reconnect and replay written by hand |
| Model only rewords computed facts | Statistics cannot be invented by design of the data path | Narrow range of answerable questions |
| Token in `localStorage` | Simple Bearer auth as the API contract requires | Readable by script if the page were compromised |

## Scaling to 100,000 concurrent fans

The current design has been measured with 50 clients from one machine only, locally and against the live site. Everything below is analysis and estimate, not a measurement.

**First bottleneck: WebSocket fan-out in the single Node.js process.** A ball message averages 571 bytes (measured). For 100,000 sockets that is about 57 MB per delivery, or roughly 180 Mbit/s sustained for balls alone, before commentary updates, chat and pings. The hub serialises the message separately for every socket, on the same event loop that runs the simulator clock and the API, so the clock would start to slip well before 100,000. Chat makes it much worse, because every message also goes to every socket.

Next in line: reconnect and page-load storms on the database (each load reads the whole current match), then prediction settlement inside the delivery transaction and the leaderboard aggregation.

Plan, in order:

1. **Serialise once per message** and batch chat (for example every 250 ms, with slow mode).
2. **Split roles:** one simulator/writer process, and stateless WebSocket gateways behind a load balancer, fed by Redis pub/sub or NATS. Size gateways from a load test; planning on 10,000 to 20,000 sockets each gives 5 to 10.
3. **Cache reads:** serve snapshots and ball ranges through a CDN or shared cache with short lifetimes. Keep a ring buffer of recent balls in each gateway so reconnects do not touch the database.
4. **Move settlement out of the delivery transaction** into an idempotent job, keep a score table or Redis sorted set for the leaderboard, and partition predictions.
5. **Database:** connection pooler, read replica, time-partitioned `Ball`.
6. **Shared rate limits** and an AI budget shared between instances. Commentary cost does not grow with viewers; moderation and Ask do, so cache Ask answers per question type and `seq`.
