# Demo guide (about 4 minutes)

## Before you start
1. `npm run build && npm start`, then open http://localhost:4000.
2. Have two windows: a desktop one and a narrow (phone-sized) one.
3. Evaluator (fan) login: `evaluator@krikbuzz.demo` / `Krikbuzz-Demo-2026`, created when `DEMO_EMAIL` and `DEMO_PASSWORD` are set to these.
4. The admin login is `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your environment. It is private.

## Script

| Step | Do | Point out |
|---|---|---|
| 1. Live centre | Watch the scoreboard | A ball every 2.5 s, run rate, batters, bowler, green **Live** |
| 2. Commentary | Scroll the timeline | "Auto" lines appear instantly; "AI" lines replace them moments later |
| 3. Predict | Sign up, pick a bucket | Open over, locked over, points and leaderboard update within about 30 s |
| 4. Chat | Send a cheer, then an insult, then six quick messages | Live delivery, 422 rejection, 429 limit |
| 5. Ask | "Who is the top scorer?", "What is the required run rate?", "What's the weather?" | Grounded figures and an honest "can't answer"; works signed out |
| 6. Admin | Sign in as admin, press **6** or **wicket** | Banner animation, both windows update together |
| 7. Resilience | Stop the server, reload the page, restart | "Reconnecting", cached scorecard, recovery with no missed balls |
| 8. Extras | Bell icon, install button in the address bar, Scorecard tab | Wicket notifications, installable app, innings summary after an innings ends |
| 9. Proof | `npm run load-test` | 50 clients, measured latency, replay after disconnect |

## If something goes wrong
- **No AI lines:** check `AI_PROVIDER` and the key; free-tier quotas can run out. The app keeps working.
- **Chat says "held":** the moderation provider is unreachable; this is intentional.
- **Score not moving:** only one server process runs the simulator; stop any other copy.
