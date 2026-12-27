# Krikbuzz Live

npm workspaces: `server/` (Express, ws, Prisma), `web/` (React, Vite, Tailwind 4), `shared/` (pure cricket rules used by both).

## Commands
- `npm run dev` · `npm run build` · `npm start`
- `npm run db:setup` (migrate, generate, seed)
- `npm test` · `npm run load-test` (needs a running server)

## Invariants
- `Match.lastSeq` is incremented in the same transaction as the ball. Sequence numbers never reset or skip.
- The engine takes `FOR UPDATE` on the match row; predictions take `FOR SHARE`. Keep both.
- Publish to WebSocket only after commit, from the engine's serial queue.
- Settlement updates only `PENDING` predictions, inside the delivery transaction.
- Never await an LLM call on the delivery path.
- LLM output is shown only after the checks in `server/src/ai/guard.js`; otherwise use the deterministic text.
- Cricket calculations live in `shared/cricket.js` only.

## Rules
- Credentials come from environment variables. Never commit `.env`.
- The public API shapes are in `docs/API_CONTRACT.md`; do not change them without updating it and the tests.
