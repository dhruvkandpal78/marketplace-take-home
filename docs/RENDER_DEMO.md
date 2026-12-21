# Relay on Render Free
The hosted demo uses a public catalogue and fictional buyer and seller accounts ending in `@demo.test`. Use a unique demo password. Buyer accounts can place simulated bids and orders. In the seller-publication candidate, self-serve sellers can save up to 10 fictional listings per account, counting drafts and published listings together. Save a private draft, reopen it in **Your listings**, then choose **Publish listing** after reviewing the public visibility warning. Only the owner can publish a completed fixed-price draft. Auction and hybrid drafts remain private. Saved edits to public listings are visible immediately after refresh. The preconfigured studio admin retains access to its own existing public listings.

The single hosted process allows up to 48 authentication attempts per minute across all visitors. The database holds up to 500 accounts through self-serve signup and up to 10 active sessions per account. These are shared demo limits. PostgreSQL accepts internal connections only. Payments are simulated. With `RELAY_HOSTED_DEMO=yes`, the candidate’s build hook prepares public, revision-pinned [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/826711e54e001c83835913827a843d8dd0a1def9) assets. The download verifies SHA-256 checksums before installing the files. The ONNX worker runs on the same instance and does not use a model API. In the seller drafting candidate, the hosted editor uses the same worker to rank eligible note details against the item name. Enter the name first, then one fictional fact per line. Relay assembles editable fields and quotes from the selected notes. The seller reviews the fields and saves explicitly. Notes stay on the instance, and the hosted editor does not use the configured `MODEL_URL`. The separate local app supports a local Ollama endpoint.

The 23 MB quantized model is loaded on demand, with one request allowed at a time. Ask Relay waits up to four seconds cold or 1.2 seconds warm. Seller drafting allows up to 12 seconds cold or five seconds warm. The shared worker can finish within those longer limits after Ask Relay has returned its fallback. Hard failures start a 30-second cooldown and log only a generic cause. If the assets are unavailable, the model process stalls, or another request is running, Ask Relay uses current listing evidence or returns Unknown, and the seller editor keeps manual entry available. [Render Free](https://render.com/docs/compute-plans) provides 0.1 CPU and 512 MB RAM. The service [can sleep and take about a minute to wake](https://render.com/docs/faq#why-is-my-free-service-sometimes-slow-to-respond). PostgreSQL accepts internal connections only and the free database expires.

## Verify a release

Release `059f9f951178fa5648c011e10c3229e8441911f0` was deployed and Render prepared the pinned model assets. A public buyer check on **Arc charger Air** confirmed that 65 W meets 45 W and falls short of 90 W. Unsupported Bluetooth returned **Unknown**. The persistent public **Loop headphones Max** listing describes a wired headset, with no detachable-cord statement. “Does the cord come off?” therefore returns **Unknown**. The fresh local seed has a separate detachable-cable statement used by the local model test.

At 20:21:47 IST on December 21, 2026, Render release `d1cf4685200e7ed272a872b6f1a658d1b2419ce6` prepared the pinned assets and `/healthz` returned `ok`. In the public buyer UI, “Is this a wired headset?” and “Are these wired headphones?” both returned **Yes**, quoted “Padded wired over-ear set · Edition 7”, and displayed `all-MiniLM-L6-v2`. “Does the cord come off?” and “Does it support Bluetooth?” returned **Unknown** without a model label. Live latency and memory were not measured.

For a future release, deploy the exact approved code commit with automatic deploys off and keep the existing database. Confirm asset preparation and `/healthz`. As a fictional buyer, open **Loop headphones Max** and ask **Is this a wired headset?**. Check for **Yes**, the exact seller quote “Padded wired over-ear set · Edition 7”, and the `all-MiniLM-L6-v2` label. A quote without the model label verifies fallback only. Confirm that questions about Bluetooth and cord detachability still return **Unknown**. Repeat the 45 W and 90 W comparisons on **Arc charger Air**. Record the deployed commit, response times and instance memory separately from the local measurements.

To reproduce the hosted-mode checks on a disposable local database:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
node tools/prepare-buyer-model.mjs
npm run build
bash local.sh ask-hosted
```

For the fallback replay, temporarily move `.local/buyer-model` out of the way, run `RELAY_TEST_MODEL_OFFLINE=yes bash local.sh ask-hosted`, and restore the directory. The browser script uses local fixture credentials and must not be pointed at the public demo.

## Review seller publication locally

Run `npm run build`, `bash local.sh test`, and `bash local.sh accounts` with Chromium installed. Each run starts a disposable PostgreSQL database. The accounts suite checks the public visibility warning, the already-open anonymous search feed, product detail and simulated buyer checkout. It also checks that an untouched draft from before startup stays private, and that ownership, roles, saved versions and the hosted quota still apply.

The candidate reuses the existing `items.demo_private` flag. Startup does not change listing visibility. Existing public listings keep their current visibility and only an owner’s explicit publish action transitions a private draft to public. Publication changes the listing version and refreshes the catalogue feed. New public auctions are outside this candidate’s scope.

The owner can edit a published listing with its current version while it has no bid, order, or outcome and, for existing auctions, before expiry. Edits are public and the sale type is fixed once published. Checkout requires a signed-in buyer other than the owner, the current version and price, and sufficient stock. Existing public hybrids can be bought one at a time while live and before their first bid. Pure auctions use bidding. The stock claim and simulated order share a transaction.

To verify seller drafting locally, build with `RELAY_HOSTED_DEMO=yes npm run build` and run `bash local.sh seller-draft` with Chromium installed. The test uses a disposable database and synthetic notes.

Live smoke on release `bdf21adfef178bdc35d43b769f28c8af0edc1ac6` returned a MiniLM-labeled draft in 3.99 seconds on the first API request using the three-line charger fixture. The result included both exact detail quotes and no saved listing. The follow-up candidate distinguishes insufficient usable facts from temporary inference unavailability and identifies existing fields before the seller replaces them.

Live smoke on release `6d0de155a1861356b634cb92b377cd9661dbe635` passed health checks. Sparse notes returned actionable HTTP 422 guidance. The charger fixture returned MiniLM and exact quotes in 5.71 seconds, and seller inventory stayed empty.

The wattage follow-up accepts equivalent W and kW values while keeping each original quote. Different wattages can coexist when each is on its own line with a clear role, such as `Input: 90 W` and `Rated output: 65 W`. Conflicting values for one role or ambiguous mixed ratings require the seller to clarify their notes.

The source coverage follow-up shows only the line numbers of omitted nonblank notes. Sellers can check those lines in the editor and add verified details manually. When the item name gives no clear category cue, the hosted suggestion leaves the editor’s category selection alone.

Live smoke on release `5e43ab18401dabb30880cb327c99eeb6bc33c032` accepted equivalent 65 W and 0.065 kW outputs and a separately labeled input with exact MiniLM source quotes. A conflicting output returned HTTP 422. Neither request saved a listing.

In the field selection follow-up, new values for blank fields are preselected. Replacing an existing field requires selecting that field explicitly. Applying selected fields changes the editor only, with no new inference request. Review and save remain separate actions.

Live smoke on release `a60750ac9df84fedf138b346e2c1ac96f815b9a4` returned HTTP 422 for an invalid item name. A valid MiniLM draft reported omitted line 4 without returning its marketing text. The requests saved no listing.

**Undo last suggestion** restores the values replaced by the most recent apply action in the current editor. Fields manually edited after applying keep their current values. Undo requires no inference request and does not save the listing.

Live Chromium on release `5572076412a55d9d2111d1f1828432d0f149980c` displayed a MiniLM suggestion and left a manually entered title unchecked. Applying the selected description preserved the title and saved nothing.

The request pacing follow-up admits one hosted inference attempt per seller every five seconds. An early repeat returns HTTP 429 with a short `Retry-After` value and leaves manual editing available. The per-seller window is held only in process memory and expires automatically. Buyer requests use their existing path.

Live Chromium on release `29a15780dc74f7df9ed46c2913ad9b77d4b2c088` showed that undo cleared an applied description and preserved a later manual title. The listing was never saved.

Pasted `Category:` and `Tags:` lines are marked as omitted. `Title:` and `Description:` labels are accepted and retained in the source quotes. A local hosted-mode pass checked six fictional note sets across audio, apparel, home, power and an unclassified item, plus buyer cable evidence, wattage and an unsupported detail.
