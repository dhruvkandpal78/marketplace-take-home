# Relay implementation

This guide describes the public release at [`d75127a`](https://github.com/dhruvkandpal78/marketplace-take-home/commit/d75127a37348883665ffa2d16ff7c8afb683bb38). Local inference is optional; the hosted demo uses fictional records, mock payments, and a private Postgres connection.

## Runtime

```mermaid
flowchart LR
    Browser["Browser: catalogue, bids, cart, seller editor"]
    Web["Next.js: UI and API"]
    DB[("PostgreSQL")]
    Worker["Settlement worker"]
    Model["Ollama: Qwen2.5 1.5B (local, optional)"]
    Browser -->|HTTP actions| Web
    Web -->|Shared SSE snapshots| Browser
    Web -->|Queries and transactions| DB
    Worker -->|Lock, recheck, settle| DB
    Web -.->|Optional local inference| Model
```

The Next.js application and the separate settlement worker share one database. Render starts both from `render-start.mjs`. A Bootstrap seed adds sample listings without resetting existing bids or orders. PostgreSQL owns inventory and auction decisions. The browser animates the countdown from the server's clock and monotonic elapsed time. SSE broadcasts a shared catalogue snapshot rather than querying separately for every connected viewer.

## Data model

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ ITEMS : sells
    USERS ||--o{ BIDS : places
    ITEMS ||--o{ BIDS : receives
    USERS ||--o{ ORDERS : buys
    ITEMS ||--o{ ORDERS : records
    USERS ||--o{ BID_RECEIPTS : scopes
    ITEMS ||--o{ BID_RECEIPTS : scopes
    BIDS ||--o| BID_RECEIPTS : records
    USERS {
      int id PK
      text email UK
      text role
    }
    SESSIONS {
      text token PK
      int uid FK
      timestamptz expires
    }
    ITEMS {
      int id PK
      int owner FK
      text kind
      jsonb specs
      int stock
      int version
    }
    BIDS {
      int id PK
      int auction_id FK
      int buyer FK
      int amount_minor
    }
    ORDERS {
      int id PK
      int buyer FK
      int item FK
      text listing_color
      bool won
      bool paid
    }
    BID_RECEIPTS {
      int buyer PK,FK
      int auction_id PK,FK
      string request_key PK
      int bid_id FK,UK
      jsonb result
    }
```

The standalone `demo_upgrades` table records applied synthetic seed batches; it has no foreign keys. Monetary amounts are integer paise. Cart state is client-side.

## Transaction contract

- **Bid:** `POST /api/bid` takes a listing ID and amount, plus an `Idempotency-Key` of 1–128 letters, digits, underscores or hyphens. It locks the listing and reads database time after the lock. No self-bids, leader rebids, or late bids. An eligible bid with at most two minutes left appends two minutes. The accepted bid and its receipt commit together.
- **Retry:** Repeating a key for the same buyer, listing, and amount returns the committed result, even after the auction closes. An amount change for that key conflicts. If the transaction rolled back, no receipt is left behind.
- **Checkout and settlement:** Cart contents do not reserve stock. The server locks and validates price, version and inventory. Hybrid Buy Now is allowed while live and before the first bid. Settlement awards a single winning unit when the bid meets the reserve; Pay Now records only a simulated payment. Orders snapshot the purchased color.
- **Account and catalogue:** `GET /api/snapshot` and `GET /api/events` are public. Buyer bid history, orders, and payments are scoped to the signed-in buyer. Seller editing is scoped to the seller and the listing they own. Category matching and catalogue filtering use the loaded snapshot, not server-side search.

## AI behavior and limits

Ask Relay answers supported product facts from listing fields and can recommend available fixed-price alternatives against supported filters. Local model checks cover supported connector and wattage questions, including strictly formatted description evidence when applicable; insufficient or conflicting evidence is not treated as proof. Seller assistance extracts and validates source lines, then arranges the supplied copy for review. It is **not** free-form listing generation from rough bullets or photos.

This is a demonstration, not production: no real payments or shipping, no persistent cart, no hosted model, and free hosting can sleep and expire. The sample catalogue uses demo renders. Long-running operations and load capacity have not been benchmarked.
