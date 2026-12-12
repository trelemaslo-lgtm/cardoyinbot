# Load tests — Phase 5

No CCU figure is claimed until this has been run against a deployed environment.

Plan: a k6 (or Node `ws`) script that signs initData for N synthetic users with a **test bot token**,
logs each in through the API worker, joins/creates rooms on the game-server, and plays scripted legal
moves. Target: 100 concurrent sockets across 25 four-player rooms, measuring p95 message latency,
error rate, Durable Object CPU and request counts against the free-plan daily limits.
