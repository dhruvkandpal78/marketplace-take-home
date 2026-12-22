# Relay · Gear exchange

A Next.js and PostgreSQL marketplace for fixed-price listings, live auctions, Buy Now, and simulated checkout and payment. All demo inventory and accounts are fictional.

[Reviewer checklist](docs/SUBMISSION.md) · [Live Render demo](https://relay-marketplace-demo.onrender.com/) · [Hosted verification and releases](docs/RENDER_DEMO.md)

[Download the 5:10 browser walkthrough (MP4)](artifacts/relay-demo.mp4?raw=true). Recorded on commit [`837fac0`](https://github.com/dhruvkandpal78/marketplace-take-home/commit/837fac0a2e36f6a78982a94fd55289bfb1ed0ff8) using fictional accounts, local PostgreSQL, and MiniLM running locally. It shows two buyers, bidding, settlement, mock checkout, Ask Relay, and seller drafting with apply and undo. It predates the current seller auction publication and settlement isolation changes. GitHub serves the raw file as a binary download.

## Run the demo

### Docker Compose

Install Docker Desktop on macOS or Windows, or Docker Engine with the Compose v2 plugin on Linux. Start Docker and run the following from the repository root in a terminal. On Windows, use Linux containers. Keep host port 3000 free.

```sh
docker compose version
docker compose up --build
```

Open [Relay on localhost](http://127.0.0.1:3000). Compose starts PostgreSQL, seeds after the database is healthy, then starts the web app and settlement worker. The standard flow runs without a model. Use `docker compose down` to stop it and keep the demo database. The database uses trust authentication on the private Compose network. Use synthetic data only.

The [Compose smoke workflow](https://github.com/dhruvkandpal78/marketplace-take-home/actions/workflows/compose-smoke.yml) checks Linux setup, then uses the public HTTP API to replay a bid receipt, reject an equal and a late bid, and observe the running worker create an unpaid win. The disposable auction uses its real three-minute seed deadline, including any anti-sniping extension. See the [successful Ubuntu Compose run](https://github.com/dhruvkandpal78/marketplace-take-home/actions/runs/50981317973). macOS and Windows Docker Desktop are outside this check.

### Native Linux

Use non-root Linux x64 with Node 24, npm, Bash and curl, and keep ports 3000 and 5668 free.

```sh
npm ci
npm run demo
```

Open [Relay on localhost](http://127.0.0.1:3000). Stop with Ctrl+C. The native runner uses embedded PostgreSQL with loopback trust authentication and stores demo data in `.local/demo`. When the default npm cache is read-only, use `npm ci --cache .local/npm-cache`.

### Review auctions and checkout

A fresh seed provides **46 listings across 13 categories**, including three auctions ending about **3, 6, and 9 minutes** after seeding. The demo accounts below share the fictional password **`counterpoint`**. Use separate browser profiles for both buyers.

| Local account | Role | Try |
| --- | --- | --- |
| `maya@demo.test` | Buyer | Find **Arc charger Air** and place the opening ₹100 bid. |
| `leo@demo.test` | Buyer | Watch the live update. Try ₹104, then ₹105 to meet the minimum and reserve. |
| `studio@demo.test` | Admin | Choose **Account → Sign in as a seller** and open the seller dashboard. |

The bid arrows and Up/Down keys use the listing’s increment. Higher typed bids can use up to two decimal places. An accepted bid in the last two minutes extends the deadline by two minutes. After settlement, check **My Bids → Wins** and try **Pay Now**. For checkout, put a fixed-price listing and a live hybrid with no bids in the cart.

For a fresh set of timed auctions without erasing existing data, run one of these commands while the relevant demo is running. Each appends 32 listings with new IDs.

```sh
# Compose
docker compose exec web npm run demo:refresh -- --confirm-new-batch
# Native Linux
DEMO=yes DATABASE_URL=postgres://market@127.0.0.1:5668/market_demo npm run demo:refresh -- --confirm-new-batch
```

## Verification

Stop the demo first. On the native Linux prerequisites, run `npm run verify` after `npm ci`. It builds Next.js and runs the HTTP regression suite against a disposable PostgreSQL cluster. It covers equal bids, increments, post-lock expiry, anti-sniping, reserve and settlement, idempotent replay, stock races, and SSE. The worker regression injects a failed winner-order insert to check rollback, settlement of a later lot, and retry. For browser, model, and environment-specific results, see [verification notes](docs/VERIFICATION.md).

## Try seller drafting

From **Account → Sign in as a seller → New listing**, enter an item name and one fictional fact per line in **Draft from product notes**. For example, enter “Compact USB-C desk charger”, “Rated output: 65 W”, and “USB-C port” on separate lines. Review the evidence, then apply only selected fields. Undo preserves later manual edits. Review the form before saving a private draft. Fixed-price, auction and hybrid drafts can be published from the dashboard after a separate review.

### Ask Relay

Open a listing and choose **Ask Relay**. Try a 45 W or 90 W requirement on **Arc charger Air**. For an evidence-based example on the hosted demo, ask “Is this a wired headset?” on **Loop headphones Max**. Unsupported claims return **Unknown**. Local and hosted listing text can differ. See the [hosted verification](docs/RENDER_DEMO.md) and [AI checks](docs/VERIFICATION.md).

### Models and limits

The hosted demo uses pinned `all-MiniLM-L6-v2` on the same instance to rank seller note lines and eligible buyer listing evidence. Seller previews use source text from the notes. Typed comparisons use application logic. Missing or conflicting evidence yields Unknown, and seller editing stays available if inference is down. Generating or applying a suggestion does not publish a listing.

Native AI is opt-in: Qwen2.5 1.5B writes a short description with cited source IDs, independently validated against the supplied facts; unsupported generations fall back to labeled source-only text. Start Ollama and run `ollama pull qwen2.5:1.5b`, or use `docker compose --profile ai up --build -d` followed by `docker compose exec ollama ollama pull qwen2.5:1.5b`. [Actual Ollama Compose verification](https://github.com/dhruvkandpal78/marketplace-take-home/actions/runs/50983679469) (Ubuntu, Ollama 0.40.25) generated all three valid fictional descriptions in 1.24–1.96 s after warmup, rejected conflicting source ratings, and saved no listings. See [verification notes](docs/VERIFICATION.md#native-seller-description-candidate) and [.env.example](.env.example) for configuration. These are bounded samples, not a reliability guarantee; the standard Compose path remains model-free and Render remains MiniLM extraction.

## Architecture and data

- **Next.js** serves the storefront, role dashboards and HTTP API. A shared SSE stream sends public inventory and database time. Buyers see live bid changes and a countdown based on that time.
- **PostgreSQL** stores users and sessions, listings and auction terms, bids and idempotency receipts, and orders. The browser holds the cart. Checkout locks listings in a consistent order and commits all lines together.
- **Bidding** locks the listing with `SELECT FOR UPDATE` and reads database time after the lock. The first bid must meet the floor; later bids must reach the current high plus the increment. Equal competing bids yield one acceptance. The database also enforces unique amounts per auction.
- **Settlement** runs in a separate worker and takes the same listing lock. It rechecks the deadline and reserve, then atomically records the result and claims stock for a qualifying winner. Each lot settles in its own transaction. The worker scans past failed lots and pauses for five seconds before rescanning after a pass with failures. The API rejects late bids even if the worker is stopped.

See the [implementation guide](docs/IMPLEMENTATION.md) and [schema](schema.sql) for tables, API routes and transaction details. [Artwork provenance](docs/ARTWORK.md) covers the synthetic images.

## Trade-offs and next week

Shared full-catalogue snapshots, client-side filtering, and an in-memory cart keep the small demo simple. The app uses simulated payment and has no shipping or email delivery. Hosted inference shares bounded CPU capacity with the marketplace.

Next week, prioritize deployment and setup coverage, transactional migrations, authentication hardening, and a wider AI evidence test set. Then add server-side pagination, per-item streams, persistent carts with retry keys, and inventory audit history.
