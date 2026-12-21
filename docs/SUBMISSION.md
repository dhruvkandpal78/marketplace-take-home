# Reviewer checklist

The original assessment prioritizes a working slice over optional breadth. Review the local build first. [Public Render demo](https://relay-marketplace-demo.onrender.com/) has synthetic state and no hosted inference.

| Assessment area | Where to verify |
| --- | --- |
| Catalogue and checkout | Fresh seed: 46 items in 13 categories. Search, filter, sort and open product details. Put a fixed-price item and an unbid hybrid listing into the cart. Confirm mock checkout and look in Orders. |
| Buyer and seller roles | Create a buyer via Account. Use the local demo seller account via Sell on Relay. Create or edit an owned listing, set fixed or auction terms, and check the item in Your listings. Buyer sessions cannot publish. |
| Concurrent bids and live state | Run `npm run verify`. The race queues two requests behind a PostgreSQL lock, then requires one HTTP 200, one HTTP 409 and one stored bid. Other cases check minimum increment, clock after lock, exact 120-second extension, reserve, replay, winning stock and shared SSE. |
| Auction close and payment | Open two profiles. Place a qualifying bid and watch it appear without reloading. After settlement, check My Bids → Wins. Pay Now is simulated and does not claim a second unit of stock. |
| AI: seller | Enter short factual product notes. Read the model’s source quotes, apply an editable suggestion, confirm review and save. Stop Ollama and confirm manual editing remains available. |
| AI: buyer | On a fresh local seed, ask **Can I remove the cord?** on **Loop headphones Max**. Qwen selects a real source ID and Relay shows the exact sentence. Ask about an unsupported detail for an unconfirmed result. |
| Setup and design | [README](../README.md) explains the Linux script, synthetic accounts, optional Compose profile, AI setup, trade-offs and verification. [Implementation guide](IMPLEMENTATION.md) maps the actual schema and transaction decisions. |
| Recording | Submit the actual private browser recording separately from Git. It uses multiple buyer sessions, a seller session, actual local Qwen, real settlement time and no real payment. |

## Important limits

- The code and fixture credentials are for a synthetic review app. The hosted administrator is separately configured and not shared by this document.
- Initial dependency and model downloads are required. Local Ollama can serve prefetched weights without a hosted model API. No hosted-quality comparison or complete fresh offline installation is claimed.
- No proxy bidding. Hosted availability is a convenience, not proof of the AI paths or a production SLA.
- Client-side filtering and shared catalogue snapshots are acceptable for this small fixture. The next iteration would add server-side pagination/indexing, per-item streams, bundled CI replay, explicit schema migrations, faster evidence selection on CPU and a wider AI evaluation set.
