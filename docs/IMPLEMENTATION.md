# Relay implementation guide

This guide describes the code, not the original proposed design. Relay is a synthetic assessment demo, not a production marketplace. The public Render deployment may be behind the local submission build; it does not run local inference.

## From browser to database

```mermaid
flowchart LR
 B[Browser: catalogue, seller, cart, My Bids] -->|JSON requests| N[Next.js pages and API]
 N -->|One shared snapshot feed per process| B
 N -->|Transactions and exact product evidence| P[(PostgreSQL)]
 W[Settlement worker] -->|Due index and item row lock| P
 N -->|Bounded structured inference| L[Local Ollama / compatible endpoint]
```

Next.js owns the page and API so this small app has one TypeScript build instead of separate React and API deployments. This trades independent frontend/backend scaling for a simpler reviewer setup. The separate worker closes auctions even when every browser is gone. We use PostgreSQL row locks rather than browser state or a process lock so multiple requests and the worker make decisions against the same committed inventory. SQLite could serialize writes, but item-scoped PostgreSQL locks better represent two concurrent bidders while allowing unrelated items to continue. SSE is one-way and the browser submits ordinary HTTP mutations, so WebSockets are unnecessary here. One shared snapshot read, not one query per viewer, drives updates. Its full snapshots are a simplicity trade-off for this small seeded catalogue.

## Schema and invariants

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : authenticates
  USERS ||--o{ ITEMS : owns
  USERS ||--o{ BIDS : places
  ITEMS ||--o{ BIDS : receives
  USERS ||--o{ ORDERS : purchases
  ITEMS ||--o{ ORDERS : supplies
  USERS ||--o{ BID_RECEIPTS : retries
  ITEMS ||--o{ BID_RECEIPTS : scopes
  BIDS ||--o| BID_RECEIPTS : records
```

- `items` holds both the catalogue and auction terms. Pure auctions have no Buy Now price; non-fixed listings have at most one stock unit. Stock cannot go negative. Timestamps are compared against a database clock. Prices and bids are integer INR paise.
- `bids` enforces a unique (auction ID, amount), even if an application bug attempts a duplicate. `bid_receipts` gives the same authenticated buyer and listing a stable replay result for the same key and amount. The application refuses to reuse a key for another amount.
- `orders` records item, buyer, quoted amount and whether it was won or paid. There can be only one winning order per item. New purchases retain the listed color and category; older purchases may not.
- `sessions` stores a digest of the random session token. Passwords use salted scrypt. Signup creates the selected buyer or seller role, while admin access is reserved for the seeded studio account. Seller API calls check the session and ownership; public seller landing is not authorization.

### What happens in a race?

1. Check a committed receipt before a retry, then lock the item and recheck. The seller edit, bid, purchase and settlement paths do not get separate competing locks for the same item.
2. Sample database time after locking, validate the auction is still live, then validate the current high bid and increment. On a qualifying late bid, add exactly two minutes to the existing deadline. A rejected bid does not extend it.
3. Commit the new bid, deadline, version and receipt together. A second buyer with the same amount cannot be accepted. The competing request must meet the newly raised minimum.
4. Settlement scans due items and rechecks under the same lock. When the reserve is met it claims one stock unit and creates a pending win in one transaction. Mock Pay Now does not touch stock.
5. Checkout locks all item rows in sorted order; a fixed listing checks the requested quantity and a hybrid requires an active auction with no accepted bid. Any unavailable line rolls back the whole cart instead of overselling.

## AI boundaries

| Feature | The model does | Code verifies |
| --- | --- | --- |
| Seller draft from rough notes | Selects source IDs for the title, ordered description and tags, plus the category | Returned JSON matches the schema; verified source IDs become exact, editable source text and quotes; seller reviews the editable fields before publishing |
| Ask Relay | Local Qwen selects source IDs. The hosted candidate uses MiniLM to rank seller sentences for supported cord and Bluetooth questions. | Public listing, version, relevance and exact source text. Supported typed comparisons and explicit seller claims also work without inference. |

The buyer-only `POST /api/check` reads the selected listing and alternatives through public-only PostgreSQL queries. Relay rechecks the selected listing’s version and visibility before returning a response. The server computes supported typed comparisons, reads stock and variant evidence, and filters available fixed-price alternatives. For other questions, the optional local Qwen2.5 model selects a source ID within eight seconds. The fallback recognizes explicit claims such as a detachable cord or Bluetooth support, quotes exactly what the seller listed and reports Unknown for conflicting or missing support. The hosted candidate uses the checked-in release’s pinned MiniLM asset manifest and an isolated, single-request CPU process. The model ranks current public listing sentences. Code requires a supported question, an explicit claim, sufficient confidence and a clear lead over distractors before displaying a citation. The server derives the verdict and carries the seller’s quote verbatim. Missing assets and busy, failed or timed-out inference fall back to listing evidence or Unknown. The buyer question and listing stay on the service instance.

## Scope

The app does not charge, contact, or ship to anyone. No proxy bidding, external-model benchmark, shipping or real seller signup. The local example administrator is for an isolated synthetic database only and must not be enabled with those credentials in a public deployment. Docker Compose is provided; check the verification notes before calling a setup path tested. A first install needs required packages and can also require container and model downloads; preloaded native inference does not need a cloud model API.
