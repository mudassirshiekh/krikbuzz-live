# API contract

JSON everywhere. Protected endpoints use `Authorization: Bearer <token>`. Errors are `{"error": "message", "code": "CODE"}`. The demo match id is `demo`.

## Public

| Method and path | Response |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `GET /api/ai/status` | `{"ai":"ok"}`, `"degraded"` or `"off"` |
| `POST /api/auth/signup` `{email,password,name}` | 201 `{token,user}` · 400 · 409 `EMAIL_TAKEN` · 429 |
| `POST /api/auth/login` `{email,password}` | 200 `{token,user}` · 401 · 429 |
| `GET /api/auth/google/config` | `{enabled:false}`, or `{enabled:true,clientId,nonce}` plus an HttpOnly nonce cookie |
| `POST /api/auth/google` `{credential,password?}` | 200 or 201 (new fan) `{token,user}` · 401 · 403 admin · 409 `ACCOUNT_EXISTS`, `GOOGLE_CONFLICT` · 429 · 503 not configured |
| `GET /api/matches` | `{matches:[{id,status,lastSeq,cycle,innings,battingTeam,score,wickets,overs,target,result,prediction:{innings,over,status}}]}` |
| `GET /api/matches/:id` | `{match, balls:[…], timing:{tickMs}}` for the current match cycle |
| `GET /api/matches/:id/balls?since=0` | `{balls:[…]}` with `seq > since`, ascending, at most 5000 |
| `GET /api/matches/:id/leaderboard` | `{leaderboard:[{rank,userId,name,points,correct,played}]}` |
| `GET /api/matches/:id/chat` | `{messages:[{id,userId,name,text,createdAt}]}` (last 50 visible) |
| `GET /api/matches/:id/summary` | `{summary: null}` or `{summary:{innings,team,total,highlights[3],source}}` |
| `POST /api/matches/:id/ask` `{question}` | `{"answer":"…"}` · 429 after 12 a minute per address |

The server keeps the newest `BALL_RETENTION` deliveries (default 100,000). On a longer-running server, `since=0` starts at the oldest one kept; `seq` numbers are never reset or reused.

`user` is `{id,email,name,role}` with `role` `fan` or `admin`.

## Protected

| Method and path | Responses |
|---|---|
| `GET /api/auth/me` | 200 `{user}` |
| `GET /api/matches/:id/predictions/me` | 200 `{predictions:[…]}` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` (fan) | 201 `{prediction}` · 409 `LOCKED`, `NOT_OPEN`, `DUPLICATE` · 403 |
| `POST /api/matches/:id/chat` `{text}` (1-280 chars) | 201 `{message}` · 202 `{status:"held",message}` · 422 `ABUSIVE` · 429 (5 per rolling 10 s) |
| `POST /api/matches/:id/simulate` (admin) `{outcome?,count?}` | 201 `{balls,ball}` |

- `over` is 1-based (1-20). `bucket` is `0-5`, `6-10` or `11+`.
- `innings` counts up across matches. Read the open window from `GET /api/matches`.
- `outcome` is one of `dot,1,2,3,4,6,wicket,wide,noball,bye,legbye`; `count` is 1-12. A forced wicket on a free hit is not out.

## WebSocket `/ws?matchId=demo&since=0`

On connect the server replays every ball with `seq > since`, then streams live. Unknown match closes with code 4004.

```json
{"type":"ball","seq":42,"matchId":"demo","cycle":1,"innings":1,"over":7,"ballInOver":6,"legal":true,
 "striker":"…","nonStriker":"…","bowler":"…","runsBat":4,"extras":0,"extraType":null,"runs":4,
 "wicket":null,"dismissed":null,"freeHit":false,"score":58,"wickets":2,"legalBalls":42,"overs":"7.0",
 "battingTeam":"…","bowlingTeam":"…","target":null,"inningsComplete":false,"result":null,
 "commentary":"…","commentarySource":"fallback","createdAt":"…","sentAt":1790000000000}
```

`seq` is a strictly increasing, gap-free integer per match. `sentAt` appears only on live messages.

| `type` | Payload |
|---|---|
| `commentary` | `{forSeq, commentary, commentarySource:"ai"}` |
| `leaderboard` | `{leaderboard:[…]}` |
| `chat` | `{message:{…}}` |
| `synced` | `{lastSeq}`: replay finished |
| `ping` | keep-alive |
