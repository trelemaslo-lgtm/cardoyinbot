# workers/game-server — Phase 2

Real-time game rooms: one **Durable Object per room** (independent state), WebSocket with the
Hibernation API, server-authoritative moves validated by `packages/game-engines`.

Planned contract (to be implemented in Phase 2, not present yet):

- Client opens `wss://…/rooms/<roomId>?token=<session JWT from the API worker>`; the DO verifies the
  JWT with the shared `SESSION_SECRET` and the seat assignment before accepting.
- Messages carry a monotonically increasing `seq` per client → duplicate / replayed moves are dropped.
- Clients send *intents* (`{type:"play", card:"QS", seq}`); the DO validates them against the engine,
  never trusting client-supplied hands, scores or results.
- Each client only ever receives its own hand plus public state (no hidden-information leaks).
- Turn timers via DO alarms; disconnect → seat held for a grace period, reconnect with a fresh token.
- Final result is written once to `game_history` / `game_history_players` through the service role.
