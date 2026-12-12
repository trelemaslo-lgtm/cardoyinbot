# packages/game-engines — Phases 2–3

Pure, deterministic TypeScript rule engines with no I/O, so each can be unit-tested in isolation
and run unchanged inside the Durable Object:

| Engine   | Phase | Notes |
|----------|-------|-------|
| Дурак (подкидной, переводной) | 2 | 2–6 players, 36 cards |
| Козёл    | 3 | 4 players, 2×2 teams |
| 108      | 3 | 2–6 players, special cards, penalties |
| Тысяча   | 3 | 2–4 players, bidding |

Every rule that differs between regions will be an explicit, documented option in the engine's
config object, never a silent default mixed from several traditions. Rule sources are cited per option.
