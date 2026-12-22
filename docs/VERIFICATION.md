# Assessment verification notes

Checked on a clean Linux x64 workspace with Node 24 and PostgreSQL 17.5, using only synthetic fixtures. Browser tests use Chromium. Native inference used local Qwen2.5 1.5B weights. Hosted-mode replays used the pinned MiniLM assets. The runs below describe the demo and its fixtures.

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

For reproducible commands, use the [README](../README.md). The [5:10 walkthrough recorded on `837fac0`](../artifacts/relay-demo.mp4?raw=true) is available in the repository. The native timing samples are single application-observed requests. There was no controlled comparison with the hosted model.

### Local model sample

In one local Ollama API run, the first completed seller draft took 34.7 seconds including cold start and shared CPU load. The buyer’s cited fact took 5.5 seconds with the model loaded. The typed 45 W comparison took 101 ms and did not invoke a model. These are individual observations, not medians or guarantees. The model-off mobile test confirms the public-facing fallback while manual commerce stays available.

Run `node --test grounding-test.mjs` to verify evidence guards without a model for invalid source IDs, contradictory seller ratings and unrelated buyer citations.

### Ask Relay model-off checks

The candidate was built with `npm run build` on Node 24.22.3. The five tests in `node --test grounding-test.mjs` passed. The disposable PostgreSQL suite passed with `MODEL_URL=http://127.0.0.1:1 bash local.sh test`, including an exact seller quote, an unsupported question, stale version rejection, and refusal to reduce a compound requirement to one number. The command exercises the API and includes the existing commerce and role checks. The late-bid timing in the table above is unrelated to Ask Relay request latency.

With the local model port closed, `MODEL_URL=http://127.0.0.1:1 bash local.sh retail-details` passed at 1440 px and 375 px in Chromium. Both widths submitted a supported question, opened the seller citation and received Unknown for underwater use.

### Hosted-mode candidate replay

The production build prepared the pinned assets with `RELAY_HOSTED_DEMO=yes npm run build`. Six grounding tests passed. `bash local.sh test` passed against disposable PostgreSQL, including exact and exclusive INR budget boundaries, unsupported compound filters and stale listing versions. `bash local.sh accounts` passed at 1440, 320 and 390 px and rejected a buyer’s attempt to ask about a private seller listing. `bash local.sh mobile` passed at 375 px with local inference offline.

`bash local.sh ask-hosted` ran actual MiniLM inference and checked exact citations, deterministic wattage results, unsupported questions, a concurrent burst and Chromium at 1440 and 375 px. A suspended inference process returned a deterministic cited answer in 1.28 s, and the next compatibility request succeeded. With model assets absent, the same Chromium widths passed. The model-free run had a 6 ms median over ten warm HTTP requests and produced no model labels.

| Local hosted-mode run | First model request | Median of 10 warm API requests | Max warm API request |
| --- | ---: | ---: | ---: |
| Unthrottled | 330 ms | 15.5 ms | 52 ms |
| Approximate 10% CPU duty cycle | 2,119 ms | 107 ms | 218 ms |

The throttle suspended and resumed the Next.js server and inference subprocess on a 10 ms running and 90 ms stopped cycle. The same 1440 and 375 px flows passed under throttling. Peak sampled combined web and inference RSS was 244,636 KiB. The separate settlement worker used 35,236 KiB, for about 273 MiB total excluding the disposable database and Chromium. Twelve concurrent evidence queries all returned successful grounded results, including two model selections, within 535 ms under the throttle. These local measurements do not include Render spin-up or establish live performance. Live resource use and request latency were not measured.

A clean `npm ci` with `ONNXRUNTIME_NODE_INSTALL=skip` imported the bundled ONNX CPU binding. The actual `render-start.mjs` entrypoint also passed on a fresh disposable PostgreSQL cluster. The smoke check hit `/healthz`, signed up a fictional buyer, found the current product version through the catalogue and received the MiniLM-selected seller quote.


### Public listing evidence follow-up

Render deployed `059f9f951178fa5648c011e10c3229e8441911f0` and prepared the model assets. The public compatibility check confirmed the 65 W rating against 45 W and 90 W requirements, and returned Unknown for unsupported Bluetooth. The public catalogue had 46 listings when inspected. None contained an eligible seller claim for the deployed cord or Bluetooth model rules. The live Loop headphones Max row has no detachable-cord evidence. Its fresh local seed counterpart does.

The follow-up replays the exact public description and connector against the pinned MiniLM assets in the local hosted-mode test. It checks five wired paraphrases, the deterministic fallback, and Unknown or no supported claim for missing detachability, unsupported Bluetooth, compound questions and contradictory wired statements. The public smoke test passed on Render commit `d1cf4685200e7ed272a872b6f1a658d1b2419ce6` at 20:21:47 IST on December 21, 2026. Render prepared the pinned assets and `/healthz` returned `ok`. As a fictional buyer, both wired-headset questions returned **Yes**, quoted “Padded wired over-ear set · Edition 7”, and displayed `all-MiniLM-L6-v2`. The cord-detachability and Bluetooth questions returned **Unknown** without a model label.

### Seller publication candidate

The production build, six grounding tests, and the `test`, `accounts`, `ask-hosted`, and `retail-details` local suites passed. The PostgreSQL suites used disposable databases and fictional listings.

Chromium verified that a saved draft stayed private, that the publication control described public visibility and required saved fields, and that an already-open anonymous tab found the listing after publication. A separate buyer signed in, opened the published product, and confirmed a simulated order. Account checks also passed at 320 and 390 px.

Role and ownership checks rejected guests, buyers, and other sellers. A pre-existing private draft stayed private across startup. A private expired auction remained unsettled. Concurrent publication requests produced one success and one conflict. A fresh anonymous snapshot, Ask Relay, and checkout respected the published version, and drafts and published listings both counted toward the hosted quota. The hosted-mode buyer suite exercised the actual pinned MiniLM model and its fallback.

### Seller drafting

After installing dependencies and stopping any local demo, use a disposable Linux fixture with Chromium. The build prepares and verifies the pinned model assets.

```sh
node --test grounding-test.mjs
RELAY_HOSTED_DEMO=yes npm run build
bash local.sh seller-draft
```

The hosted-mode Chromium suite used fictional notes and accounts at a 375 px viewport. It exercised the real MiniLM label and exact quotes, keyboard field selection, one-step undo preserving later edits, validation errors, and private manual save with model assets absent. A 4.2-second worker pause checked delayed cold inference. A local repeat within the seller window returned HTTP 429 with `Retry-After`, kept the editor editable, and allowed normal MiniLM inference after reset. Concurrent Ask Relay requests continued to return the correct listing evidence.

The hosted-mode quality replay for `e281e2b` used six fictional note sets across audio, apparel, home, power and an unclassified item. Five returned exact MiniLM source quotes and the sparse case returned HTTP 422. Category and tags metadata appeared only as omitted line numbers. Seller inventories stayed empty. Buyer checks passed for the exact public-only local cable quote, deterministic wattage and an unsupported detail.

| Verified live release | Seller result |
| --- | --- |
| `bdf21adfef178bdc35d43b769f28c8af0edc1ac6` | First API request for the three-line charger fixture returned MiniLM and both exact detail quotes in 3.99 s. |
| `6d0de155a1861356b634cb92b377cd9661dbe635` | Health passed. Sparse notes returned actionable 422 guidance. The charger fixture returned MiniLM and exact quotes in 5.71 s. |
| `5e43ab18401dabb30880cb327c99eeb6bc33c032` | Equivalent 65 W and 0.065 kW outputs and a separately labeled input were accepted with exact quotes. Conflicting output returned 422. |
| `a60750ac9df84fedf138b346e2c1ac96f815b9a4` | An invalid name returned 422. A valid MiniLM draft reported omitted line 4 without echoing its marketing text. |
| `5572076412a55d9d2111d1f1828432d0f149980c` | In Chromium, the entered title stayed unchecked. Applying only the suggested description preserved the title. |
| `29a15780dc74f7df9ed46c2913ad9b77d4b2c088` | In Chromium, undo cleared the applied description and preserved a later manual title. |
| `9d15ee0bb3f99e04dfa99f200c7c2696f575ef11` | A normal draft and a repeat outside the five-second window both returned MiniLM. The 429 behavior was verified locally. |

These live seller checks saved no listings. Reported times are individual observed API responses. They do not include a controlled Render performance comparison.

### Final submission candidate

A clean Linux checkout of seller candidate `4f12c562cb3cb3e594598b24a2fe756296849f52` with the bid fix passed `npm ci` and `npm run build` under Node 24. The fresh private database contained 46 public listings across 13 categories, one admin, two buyers, and three auctions ending within ten minutes.

- The `local.sh test` HTTP suite passed. Equal bids queued behind the item lock produced one acceptance and one conflict. A qualifying late bid extended the deadline by 120 seconds. A request that waited past closing was rejected.
- Chromium at 375 px exercised the listing bid controls with fictional ₹5 and ₹2.35 auctions. Both arrows and both keys honored each auction’s increment and floor. The browser blocked invalid precision and a bid over the API limit, preserved an amount when its minimum rose, and submitted an off-step ₹111.17 as 11,117 paise. The API rejected a bid that became stale in flight and an expired bid, with zero stored bids for the expired fixture.
- All nine grounding checks and the `local.sh ask-hosted` and `local.sh seller-draft` suites passed with the pinned MiniLM assets. Buyer checks covered cited evidence, Unknown answers, and worker fallback. Seller checks covered exact source lines, field selection and undo, rate limiting, and manual private save with inference unavailable.

These results are from loopback testing with disposable fixtures. The optional Ollama and Docker Compose paths were outside this pass. The separate recording was not reviewed during this pass.

### Native seller description candidate

On Linux, the disposable fixture exercised the existing local OpenAI-compatible adapter with `qwen2.5:1.5b` Q4_K_M weights served by llama.cpp b13597 on loopback. The model artifact came from the Ollama Qwen2.5 1.5B manifest. No seller input was sent to a hosted model. The Ollama protocol adapter was not rerun for this candidate. The hosted MiniLM route remains rank-and-extract.

With the local model running, use this entry point to replay the browser and HTTP checks.

```sh
npm run build
PROVIDER=openai MODEL_URL=http://127.0.0.1:11435 bash local.sh seller-prose
RELAY_TEST_PROSE_OFFLINE=yes MODEL_URL=http://127.0.0.1:1 bash local.sh seller-prose
```

| Fictional fixture | Observed description and result |
| --- | --- |
| Pebble desk lamp | “Pebble desk lamp has a frosted glass shade and a brass base.” Generated and verified in Chromium in 1,356 ms. The injected instruction and warranty line were omitted. |
| Compact desk charger | “Compact desk charger has a rated output of 65 W, a USB-C connector, and a matte black finish.” Generated and verified in 2,126 ms. |
| Juniper headphones | “Juniper headphones have a detachable braided cable, a padded headband, and a 3.5 mm connector.” Generated and verified in 2,021 ms. |
| Cedar canvas jacket | Source-only in 1,750 ms. Qwen changed a factual phrase by adding wording outside the permitted form. |
| Delta accessory | A composite measurement phrase remained source-only. |
| Conflicting charger outputs | HTTP 422 with wattage clarification. |
| Pebble desk lamp, model absent | Labeled source-only preview in Chromium in 86 ms. |

The times are single local observations from a running model process or the stated fallback, not cold-start or live Render measurements. The browser checked exact source quotes, preserved a populated title, and exercised selected fields, review and undo without a save request. The fixture also checked that a buyer cannot draft and can still check a listing's typed wattage. The independent gate tests cover changed ratings and units, unsupported claims, negation, misleading attachment, injected text and mismatched citations.

A synthetic response injected through a loopback test adapter cited two valid lines and added an unsupported 99 W claim. The seller API returned source-only text without the added claim or a model label.


### Ollama Compose profile follow-up

[Ubuntu GitHub Actions run 50983679469](https://github.com/dhruvkandpal78/marketplace-take-home/actions/runs/50983679469) executed the actual optional Compose AI profile on commit `71c0b9fa7fe244ccf7265029be958745bc79c584`. It started Ollama 0.40.25, pulled `qwen2.5:1.5b`, warmed it locally, and exercised Relay's `/api/draft` through the default Ollama `/api/generate` adapter. Three fictional valid inputs generated independently validated descriptions with exact notes: lamp 1,960 ms, charger 1,243 ms, headphones 1,281 ms. A separate conflicting-wattage request returned 422. The fictional seller's inventory remained empty. The job cleaned the disposable stack and data/model volumes. These are single warm API observations from Ubuntu on this runner, not a cold-start or cross-platform guarantee; invalid or unsupported model output still falls back to a labeled source-only draft. The default Compose path is model-free and hosted Render remains extractive MiniLM.
