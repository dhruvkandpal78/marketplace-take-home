# Acceptance and seed plan

**Proposed checks · none executed.** Record commit, runtime versions, commands, exit codes and sanitized evidence for every run. A planned test is not a pass.

## Reproducible fixtures

- Create an isolated PostgreSQL database per run, apply production migrations and test through the running HTTP entry point with separate authenticated sessions. Never target a developer’s persistent demo volume. Use synthetic accounts and locally bundled images.
- Seed one admin and two buyers, 32 listings across audio, computing, cameras and accessories. Per category include four fixed, two auction and two hybrid listings. Include stock one and multiple, typed connector and power specs, missing values, and overlapping titles for search. Generate demo credentials locally and keep them out of Git.
- Set three live auction deadlines at database time +3, +6 and +9 minutes. First lot starts at ₹100, increments ₹5 and has a ₹105 reserve. Second has a high reserve. Third is hybrid. Include a separate scheduled lot. Assert counts and offsets against the stored seed timestamp.
- Restart twice and compare IDs, deadlines and user state. Reject refresh without each safety guard. Confirm explicit refresh creates a separately labeled batch and preserves old records.

## Release gates

| Case | Exercise and expected evidence |
|---|---|
| Clean clone | From an empty volume run the documented Compose command. Wait for health, open home and detail, sign up, log out and back in. Restart with model absent and complete commerce. Scan tracked files and history for credentials |
| Catalogue | At 375 px and desktop inspect images, specs, prices, tap targets, keyboard focus and empty states. Combine keyword and category, check both price directions, newest and ending soon across pagination |
| Permissions | Forge admin signup, foreign seller edits, buyer IDs and another buyer’s cart, wins and payment. Reject unauthorized calls with unchanged rows. Valid owner edits work before bidding. Reject stale versions and edits after a bid |
| Bid floor | With start 10000 and step 500 paise reject 9999, accept 10000, reject leader rebid and seller bid. Other buyer fails at 10499 and succeeds at 10500. Reject fractional, negative and overflowing values. Public history contains no email or account ID |
| Equal race | Hold the listing lock on a third connection. Start two equal first bids from different buyers, confirm both are waiting via pg_stat_activity, then release. Expect one success, one conflict and one row. Repeat 50 times on fresh lots. Direct duplicate insert must violate the unique constraint |
| Lock crosses deadline | Begin before end, hold listing lock until database clock passes end, then release a waiting bid. Require conflict, zero bids and unchanged deadline. Reject scheduled, exact-end and already settled cases |
| Extension | Compare stored end before and after accepted bids with 121 and 90 seconds left. Expect zero and exactly +120 seconds respectively. Unit-test the inclusive 120-second boundary with fixed instants. Rejected bids never extend. Repeat with alternating buyers and verify a worker holding a stale due ID skips the extended lot |
| Settlement | Run two workers on due lots with no bids, below reserve, exactly reserve and above. Assert no sale for first two, one pending win and stock zero for each other. Restart worker after downtime. Pay twice concurrently and verify one paid order and no second stock change |
| Cart races | Two buyers check out the last unit simultaneously. Exactly one succeeds. Race hybrid checkout against first bid and force both lock orders. Reject purchase after bid and bid after purchase. Reject expired hybrid, quantity two, stale quote and insufficient stock in a mixed cart. Verify complete rollback including cart |
| Retries | Repeat checkout with same key and payload after response loss. Return original order even with empty cart. Changed payload must conflict. Check totals, historical title and buyer isolation |
| Live delivery | Compare 1 and 50 active clients on one process after initial snapshots. Count SQL reads during 10 idle seconds and one bid burst. Expect one reconciliation batch per tick independent of viewer count and shared refreshes per changed ID. Measure commit to last visible update under 2 s in healthy tabs. Drop listener, reconnect browser, hide tab and skew wall clock ±1 hour. Check recovery, no version regression and subscriber cleanup |

## AI evidence gates

1. Prefetch with ollama pull qwen2.5:1.5b and record model digest, hardware, provider and settings. Run both features with external networking disconnected and local services available. Record elapsed request-to-validated-result for one unloaded-model request and five warm requests per feature, including failures. Report raw samples and warm median.
2. Use notes with explicit product name, category, 65 W and USB-C but no warranty. Confirm editable fields and exact references. Try fabricated warranty, changed number, negation, wrong offsets, prompt injection and malformed JSON. Reject unsupported output before save.
3. Compare a USB-C device requiring at least 45 W against documented 65 W, 30 W and absent power. Expect compatible, incompatible and unknown given otherwise matching requirements. Substitute a neighboring product’s citation or stale version and require unknown.
4. Repeat via a second real local provider if implemented. Stop inference and verify a clear unavailable state plus working checkout. Keep validator fixtures separate from live evidence.

Block release for failed startup, committed secrets, duplicate or late accepted bids, overselling or simulated model output presented as live. Label any missing recording, provider or offline verification explicitly.
