# Relay on Render Free
The hosted demo uses a public catalogue and fictional buyer and seller accounts ending in `@demo.test`. Use a unique demo password. Buyer accounts can place simulated bids and orders. In the seller-publication candidate, self-serve sellers can save up to 10 fictional listings per account, counting drafts and published listings together. Save a private draft, reopen it in **Your listings**, then choose **Publish listing** after reviewing the public visibility warning. Only the owner can publish a completed draft. Auctions and hybrids stay private until explicitly published. They require one unit and an end time after both the start and the current database time. Scheduled starts are allowed. Saved edits to public listings are visible immediately after refresh. The preconfigured studio admin retains access to its own existing public listings.

The single hosted process allows up to 48 authentication attempts per minute across all visitors. The database holds up to 500 accounts through self-serve signup and up to 10 active sessions per account. These are shared demo limits. PostgreSQL accepts internal connections only. Payments are simulated. With `RELAY_HOSTED_DEMO=yes`, the candidate’s build hook prepares public, revision-pinned [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/826711e54e001c83835913827a843d8dd0a1def9) assets. The download verifies SHA-256 checksums before installing the files. The ONNX worker runs on the same instance and does not use a model API. In the seller drafting candidate, the hosted editor uses the same worker to rank eligible note details against the item name. Enter the name first, then one fictional fact per line. Relay assembles editable fields and quotes from the selected notes. The seller reviews the fields and saves explicitly. Notes stay on the instance, and the hosted editor does not use the configured `MODEL_URL`. The separate local app supports a local Ollama endpoint.

The 23 MB quantized model is loaded on demand, with one request allowed at a time. Ask Relay waits up to four seconds cold or 1.2 seconds warm. Seller drafting allows up to 12 seconds cold or five seconds warm. The shared worker can finish within those longer limits after Ask Relay has returned its fallback. Hard failures start a 30-second cooldown and log only a generic cause. If the assets are unavailable, the model process stalls, or another request is running, Ask Relay uses current listing evidence or returns Unknown, and the seller editor keeps manual entry available. [Render Free](https://render.com/docs/compute-plans) provides 0.1 CPU and 512 MB RAM. The service [can sleep and take about a minute to wake](https://render.com/docs/faq#why-is-my-free-service-sometimes-slow-to-respond). PostgreSQL accepts internal connections only and the free database expires.

## Verify a release

Release `059f9f951178fa5648c011e10c3229e8441911f0` was deployed and Render prepared the pinned model assets. A public buyer check on **Arc charger Air** confirmed that 65 W meets 45 W and falls short of 90 W. Unsupported Bluetooth returned **Unknown**. The persistent public **Loop headphones Max** listing describes a wired headset, with no detachable-cord statement. “Does the cord come off?” therefore returns **Unknown**. The fresh local seed has a separate detachable-cable statement used by the local model test.

At 20:21:47 IST on December 21, 2026, Render release `d1cf4685200e7ed272a872b6f1a658d1b2419ce6` prepared the pinned assets and `/healthz` returned `ok`. In the public buyer UI, “Is this a wired headset?” and “Are these wired headphones?” both returned **Yes**, quoted “Padded wired over-ear set · Edition 7”, and displayed `all-MiniLM-L6-v2`. “Does the cord come off?” and “Does it support Bluetooth?” returned **Unknown** without a model label. Live buyer latency and memory were not measured.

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

Run `npm run build`, `bash local.sh test`, and `bash local.sh accounts` with Chromium installed. Each run starts a disposable PostgreSQL database. The accounts suite checks the public visibility warning, the already-open anonymous search feed, product detail, auction bidding and simulated buyer checkout. It also checks that an untouched draft from before startup stays private, and that ownership, roles, saved versions and the hosted quota still apply.

The candidate reuses the existing `items.demo_private` flag. Startup does not change listing visibility. Existing public listings keep their current visibility and only an owner’s explicit publish action transitions a private draft to public. Publication changes the listing version and refreshes the catalogue feed. The auction schedule and accepted bids become public on publication. Hybrid Buy Now is available during the auction until the first bid.

The owner can edit a published listing with its current version while it has no bid, order, or outcome and, for auctions, before expiry. Edits are public and the sale type is fixed once published. Checkout requires a signed-in buyer other than the owner, the current version and price, and sufficient stock. Public hybrids can be bought one at a time while live and before their first bid. Pure auctions use bidding. The stock claim and simulated order share a transaction.

## Review seller drafting

Follow [Try seller drafting](../README.md#try-seller-drafting) with a fictional seller. The example starts with `Compact USB-C desk charger`, followed by `Rated output: 65 W` and `USB-C port` on separate lines. Check for the on-instance MiniLM label and both exact detail quotes. Select only the fields you want to apply. Undo should leave later manual edits intact. For a smoke check, stop before saving and confirm **Your listings** is empty for the new account.

If notes are sparse or wattage is conflicting or ambiguous, the editor asks for clarification. Pasted category and tags metadata appear as omitted line numbers. If inference is temporarily unavailable, use manual editing. An early retry returns 429 and shows the remaining wait in seconds. That bound was verified in the disposable local fixture. Hosted drafting stores the window only in memory and has no note egress or automatic save or publication.

Run `RELAY_HOSTED_DEMO=yes npm run build` and `bash local.sh seller-draft` with local Chromium to reproduce the hosted-mode checks. See [Seller drafting verification](VERIFICATION.md#seller-drafting) for the individual live releases, measured timings and local fallback observations.
