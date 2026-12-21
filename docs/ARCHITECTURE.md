# Catalogue and bidding marketplace

**Design proposal · Dhruv Kandpal · AI-assisted planning**  
No implementation or measured performance is claimed. The first milestone is a two-buyer race through the HTTP API against real PostgreSQL.

## Runtime

Docker Compose will run a Next.js TypeScript app on Node, PostgreSQL and a settlement worker using the same domain functions as the API. A local Ollama endpoint is optional for commerce. Keep secrets outside Git and ship only placeholder configuration in .env.example. Bind demo ports to loopback.

PostgreSQL owns time, inventory and outcomes. Use READ COMMITTED transactions on one pooled connection per operation. Commit before responding. Roll back the entire operation on any failed check. All writers use listing rows as the common lock, in ascending ID order for multi-item operations.

## Proposed relational model

All fields required unless marked nullable. Monetary amounts use integer paise in INR. Serialize bigint values as decimal strings and timestamps as ISO UTC. Use restrictive foreign keys for purchase and bid records.

```mermaid
erDiagram
  ACCOUNT ||--o{ SESSION : authenticates
  ACCOUNT ||--o{ LISTING : owns
  ACCOUNT ||--o{ BID : places
  ACCOUNT ||--o{ CART_ITEM : selects
  ACCOUNT ||--o{ PURCHASE : receives
  LISTING ||--o| AUCTION : configures
  AUCTION ||--o{ BID : attracts
  LISTING ||--o{ CART_ITEM : appears_in
  PURCHASE ||--|{ ORDER_LINE : contains
  LISTING ||--o{ ORDER_LINE : supplies
  BID o|--o| ORDER_LINE : wins
  ACCOUNT {
    uuid id PK
    citext email UK
    text password_hash
    text role
  }
  SESSION {
    bytea token_hash PK
    uuid account_id FK
    timestamptz expires_at
  }
  LISTING {
    uuid id PK
    uuid owner_id FK
    text title
    text description
    text category
    text_array tags
    jsonb specs
    text image_path
    text kind
    bigint price_minor "nullable"
    int stock
    bigint version
    timestamptz created_at
  }
  AUCTION {
    uuid listing_id PK,FK
    timestamptz starts_at
    timestamptz ends_at
    bigint start_minor
    bigint reserve_minor "nullable"
    bigint increment_minor
    text outcome "nullable until final"
  }
  BID {
    uuid id PK
    uuid auction_id FK
    uuid buyer_id FK
    bigint amount_minor
    timestamptz accepted_at
  }
  CART_ITEM {
    uuid buyer_id PK,FK
    uuid listing_id PK,FK
    int quantity
    bigint quoted_minor
  }
  PURCHASE {
    uuid id PK
    uuid buyer_id FK
    text status
    text request_key
    timestamptz created_at
  }
  ORDER_LINE {
    uuid purchase_id PK,FK
    uuid listing_id PK,FK
    uuid winning_bid_id FK,UK "nullable"
    int quantity
    bigint unit_minor
    text title_snapshot
  }
```

- Enable citext. Map text_array to text[]. Roles are buyer or admin. Signup always creates a buyer. Store Argon2id hashes and opaque expiring session digests. Use HttpOnly SameSite cookies, Secure over HTTPS, same-origin mutation checks and login throttling.
- CHECK nonblank titles, object specs, stock ≥ 0, version ≥ 1 and positive quantities and amounts. Validate local image paths, category and typed spec units. Fixed requires price and no auction. Auction requires null price. Hybrid requires Buy Now price. Both auction kinds require one auction row and one initial unit. Enforce cross-table invariants with a deferred constraint trigger. Require starts_at < ends_at and reserve, if supplied, ≥ start. Index open auctions by ends_at.
- UNIQUE (auction_id, amount_minor) supports reverse lookup of the leader. UNIQUE (buyer_id, request_key) protects purchase retries. Compare retry payload against stored lines and reject conflicting reuse. Use a reserved server key namespace for wins. Tie winning bid to its listing with a composite FK to BID(id, auction_id) backed by a unique pair. Only settlement creates pending purchases. Paid is terminal.
- Outcomes are sold, bought or no_sale. A no-sale retains the unit but blocks purchase. Derive scheduled, live and awaiting settlement from dates and null outcome. Increment listing version on each public change. Avoid duplicating the high bid in a mutable counter.

## HTTP contract

All routes below use /api. Validate JSON with Zod, reject unknown fields, derive the actor from the session and scope reads and writes in SQL. Return 401 for missing authentication, 403 for role violations, 404 for inaccessible private records, 422 for malformed values, 409 for state conflicts and 503 for unavailable inference.

| Method and path | Access | Contract |
|---|---|---|
| POST /signup, /login, /logout | Public or current session | Email and password for first two, revoke on logout |
| GET /me | Signed in | Current identity and role |
| GET /listings | Public | q, category, sort by newest, price asc/desc or ending soon, cursor with ID tie-break. Display high or start for auctions, fixed price otherwise. Live auctions first for ending soon |
| GET /listings/:id | Public | Image, description, tags, specs, prices, availability, server time and masked history. Hide reserve and account IDs |
| POST /listings, PATCH /listings/:id | Admin owner | Create or edit terms and content. Reject stale version, bids, prior sales or expired auctions. Lock and recheck before edit |
| POST /listings/:id/bids | Buyer | amount_minor, return accepted bid and authoritative end |
| GET /listings/:id/events | Public | SSE snapshot, version and clock samples |
| GET /cart, PUT or DELETE /cart/:id | Buyer | Own lines only. PUT sets quantity and stores server quote |
| POST /checkout | Buyer | Confirm exact lines, quantities and prices with Idempotency-Key. Return paid mock purchase |
| GET /wins, GET /orders | Buyer | Own winning lines including payment state, own purchases |
| POST /orders/:id/pay | Buyer owner | Idempotent mock payment of pending win |
| POST /ai/draft | Admin | Notes to editable, cited fields |
| POST /listings/:id/compatibility | Buyer | Requirement to verdict, citations and explanation |

## Transaction boundaries

1. **Bid.** Lock listing FOR UPDATE, then auction FOR UPDATE. Read clock_timestamp() in a subsequent statement. Transaction start time could precede a lock wait. Accept only a buyer other than owner or current leader, with stock, no outcome and starts_at ≤ sampled time < ends_at. First amount must be ≥ start, thereafter ≥ high + increment. Use exact integer arithmetic. Insert bid. If remaining time ≤ 120 seconds add 120 seconds to the previous end, repeatable on subsequent qualifying bids. Publish version via transactional pg_notify. Mask history with auction-local aliases.
2. **Close.** Worker scans due IDs every 500 ms, including on restart. Lock each as above and recheck time and outcome, skipping extended auctions. Without bids or below reserve set no_sale. Otherwise decrement stock with a stock ≥ 1 guard, record sold and create one pending purchase with the winning bid in the same commit. My Wins reads these lines. Pay Now locks the buyer’s purchase and marks paid without touching stock. Delayed workers cannot admit late bids.
3. **Checkout.** Cart placement reserves nothing. Serialize cart writes on the buyer account, resolve retries before reading cart, then lock all affected listings in ID order and their auction rows. Revalidate the confirmed cart, actor, quote and inventory. A hybrid permits quantity one only while live and before its first accepted bid. Whichever locks first between bid and purchase determines eligibility. Decrement guarded stock, mark hybrid bought, snapshot lines, record paid mock purchase and remove purchased cart rows atomically. Any failure leaves every line intact. No payment network, email or shipping.

## Live delivery and time

Each Node process maintains one dedicated LISTEN connection and a subscriber set per active auction. Subscribe before loading the initial snapshot. Coalesce invalidations by ID, read once per changed auction per process and broadcast the latest public version to all tabs. Discard older versions and rerun if invalidated mid-read. Disable proxy buffering, bound slow-client queues and remove empty sets. Reconnect always fetches current state. On listener loss resubscribe then refresh all active IDs. Reconcile versions in one batched query each second to recover missed events. Target under two seconds on a healthy local network.

Anchor database time to performance.now() at receipt with half-round-trip compensation from a timed detail request. Advance locally using monotonic elapsed time. Resample on visibility change, reconnect and periodically using shared database clock samples from the broadcaster. Never trust device wall time. At zero disable bidding and show awaiting confirmation until authoritative refresh. Only server checks decide acceptance.

## Local evidence

Start with Ollama qwen2.5:1.5b for modest hardware. Configure provider, model and local base URL. A second adapter can use a local OpenAI-compatible chat endpoint. Both implement generate(schema, input) with deadlines, input limits and strict response validation. Treat supplied text as data and give models no tools.

- Seller splits notes into numbered spans. Model selects title, description, category and tags with verbatim quotes and offsets. Require extractive phrases, approved category mappings, matching units, polarity and exact source spans. Reject unsupported claims including implied warranties. Show gaps for manual editing and require explicit save.
- Buyer loads only this listing’s versioned structured specs. Model extracts requirement and selects cited evidence. Validate values against the request and exact spec paths. Compare supported units and connectors in code. A proven conflict gives incompatible. Missing, ambiguous, stale or wrong-product evidence gives unknown. Render validated model-selected reasons with exact values. Reject unsupported explanations.
- A tiny per-item spec set needs direct lookup. Embeddings would introduce approximate matches across similar products. Small models may produce invalid JSON. Show unavailable or manual entry on timeout or failed validation, never simulated AI. Measure cold and warm runs before claiming offline support.

## Demo lifecycle

Planned startup is docker compose up --build with migrations and seed only on a fresh demo database. Maintain a seed marker. Restart preserves accounts, bids, carts, orders and deadlines. Proposed npm run demo:refresh -- --confirm-new-batch requires an explicit demo environment, allowlisted database name and confirmation flag. Acquire an advisory transaction lock and create a labeled new batch with fresh IDs and database-relative deadlines. Print batch IDs and times. Keep prior batches accessible via filter. Never truncate or rewrite existing records.
