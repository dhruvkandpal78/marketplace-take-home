# Assessment verification notes

Checked on a clean Linux x64 workspace with Node 24 and PostgreSQL 17.5, using only synthetic fixtures. Browser tests use Chromium. Inference uses locally stored Qwen2.5 1.5B weights. Test numbers below describe this demo run, not production capacity.

| Check | Observed |
| --- | --- |
| Dependency installation and build | The locked dependencies installed into a new workspace. Next.js production build succeeded. |
| Two equal bids | Both requests were observed waiting on the row lock; one HTTP 200, one HTTP 409, one stored row. |
| Timing and settlement | Anti-sniping moved the prior deadline by exactly 120,000 ms; an expired bid after a lock wait was rejected. Wins used one stock claim, even with repeated mock payment. |
| Cart and public visibility | Mixed cart failures rolled back, last-stock and hybrid races did not oversell, and 12 SSE subscribers received one shared snapshot. Reserve stayed private. |
| Seller access | Guest and buyer were denied private inventory, and another seller could not read or edit the first seller’s listing. |
| Bid retry | Same-key replay worked even after close; changed amount with the same key conflicted; rollback did not consume the key. |
| UX | At 1440 and 375 px: responsive seller landing, real edit entry, retail views, color variants, gallery angles, cart and support. Clock skew and unavailable inference did not prevent a valid mobile bid. |
| Buyer evidence | The model returned a real cited listing fact for “Can I remove the cord?”; unsupported questions remained unknown. Typed compatibility checked 45 W against 65 W and did not claim to use the model. |
| Seller evidence | Local Qwen selected a category, title fact, ordered factual notes and tags from rough bullets; the API returned source quotes. The UI required review before saving. |

For reproducible commands, use the [README](../README.md). The recorded walkthrough is shared separately. Local model timings are single application-observed requests and depend on CPU load and model warmup; no hosted comparison was run.

### Local model sample

In one local Ollama API run, the first completed seller draft took 34.7 seconds including cold start and shared CPU load. The buyer’s cited fact took 5.5 seconds with the model loaded. The typed 45 W comparison took 101 ms and did not invoke a model. These are individual observations, not medians or guarantees. The model-off mobile test confirms the public-facing fallback while manual commerce stays available.

Run `node --test grounding-test.mjs` to verify evidence guards without a model for invalid source IDs, contradictory seller ratings and unrelated buyer citations.
