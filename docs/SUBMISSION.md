# Reviewer checklist

The original assessment prioritizes a working slice over optional breadth. Review the local build first. [Public Render demo](https://relay-marketplace-demo.onrender.com/) has synthetic state. Use the [Render runbook](RENDER_DEMO.md) to check the verified seller and buyer paths and their release IDs.

| Assessment area | Where to verify |
| --- | --- |
| Catalogue and checkout | Fresh seed: 46 items in 13 categories. Search, filter, sort and open product details. Put a fixed-price item and an unbid hybrid listing into the cart. Confirm mock checkout and look in Orders. |
| Buyer and seller roles | Create a buyer via Account. Select Account → Sign in as a seller for the seeded local seller. Save a fictional fixed-price draft. Reopen it under Your listings and choose **Publish listing** after reviewing the visibility warning. Use a signed-out browser to find it, then a buyer account to place a simulated order. Repeat with a fictional auction to verify bidding and a hybrid to verify Buy Now before the first bid. |
| Concurrent bids and live state | Run `npm run verify`. The race queues two requests behind a PostgreSQL lock, then requires one HTTP 200, one HTTP 409 and one stored bid. Other cases check minimum increment, clock after lock, exact 120-second extension, reserve, replay, winning stock and shared SSE. |
| Auction close and payment | Open two profiles. Place a qualifying bid and watch it appear without reloading. After settlement, check My Bids → Wins. Pay Now is simulated and does not claim a second unit of stock. |
| AI: seller | Follow [Try seller drafting](../README.md#try-seller-drafting) from **Account → Sign in as a seller → New listing**. Check the hosted MiniLM label and exact notes, keep a populated field unchecked, apply a selected field, then undo. If you save, use **Save private draft** after review. To review genuine description generation, use the [native Qwen rehearsal](VERIFICATION.md#native-seller-description-candidate). See [hosted verification](VERIFICATION.md#seller-drafting) for hosted model-off and retry checks. |
| Ask Relay | The **fresh local seed** of **Loop headphones Max** includes a detachable cable. Prepare the pinned weights and run `bash local.sh ask-hosted` to check the quote and model label. The public listing says “Padded wired over-ear set · Edition 7”, so “Can I remove the cord?” returns **Unknown**. On the verified public release, ask “Is this a wired headset?” and expect **Yes**, the exact seller quote, and the `all-MiniLM-L6-v2` label. A Bluetooth question returns **Unknown**. See the [Render runbook](RENDER_DEMO.md). |
| Setup and design | [README](../README.md) explains the Linux script, synthetic accounts, optional Compose profile, AI setup, trade-offs and verification. [Implementation guide](IMPLEMENTATION.md) maps the actual schema and transaction decisions. |
| Recording | [Download the 5:10 walkthrough (MP4)](../artifacts/relay-demo.mp4?raw=true). Recorded on `837fac0` with synthetic local PostgreSQL and MiniLM running locally. It shows two buyers, bidding, settlement, mock checkout, Ask Relay, and seller drafting with apply and undo. It predates the current seller auction publication and settlement isolation changes. |

## Important limits

- The code and fixture credentials are for a synthetic review app. The hosted administrator is separately configured and not shared by this document.
- The model-free path requires dependencies only. The hosted path uses a pinned, on-instance MiniLM worker for ranking and extraction. Native Qwen is optional and Ollama can serve prefetched weights locally. See the verification notes for observed results and timing scope.
- No proxy bidding. Hosted availability is a convenience, not proof of the AI paths or a production SLA.
- Client-side filtering and shared catalogue snapshots are acceptable for this small fixture. The next iteration would add server-side pagination/indexing, per-item streams, bundled CI replay, explicit schema migrations, faster evidence selection on CPU and a wider AI evaluation set.
