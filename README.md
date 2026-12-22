# Relay · Gear exchange

A Next.js and PostgreSQL marketplace with fixed-price listings, live auctions, Buy Now and mock payments. The [public Render demo](https://relay-marketplace-demo.onrender.com/) uses fictional accounts and on-instance MiniLM for seller drafting and Ask Relay. Native development can use optional local Ollama. No real payments, shipping or email.

[Reviewer checklist](docs/SUBMISSION.md) · [Implemented architecture](docs/IMPLEMENTATION.md) · [Artwork provenance](docs/ARTWORK.md) · [Verification](docs/VERIFICATION.md)

## Start here

From a clean clone on **non-root Linux x64 with Node 24, npm, Bash and curl**, use the rehearsed production path. Keep ports 3000 and 5668 free.

```sh
npm ci && npm run demo
```

If your default npm cache is read-only, use `npm ci --cache .local/npm-cache` before `npm run demo`. Open [Relay](http://127.0.0.1:3000). This uses the optional Linux PostgreSQL 17.5 binary package to run a real persistent cluster in .local/demo. Stop with Ctrl+C. Run one local mode at a time. Only use this on a trusted development machine. The loopback database uses trust authentication. Do not expose it or use real data.

**Compose alternative** for Docker Compose v2 (configuration supplied, Docker unavailable on the test machine).

```sh
docker compose up --build
```

This builds the app, waits for PostgreSQL, seeds once, then starts web and worker. Only the web port is published to loopback. The database trusts the private Compose network. Use docker compose down to stop while keeping the data volume.

### Try it

The three synthetic accounts share the public demo password `counterpoint`. Use separate browser profiles.

| Account | Role | Exercise |
| --- | --- | --- |
| maya@demo.test | Buyer | Search for Arc charger Air, bid ₹100 |
| leo@demo.test | Buyer | Watch the live bid, try ₹104 and then ₹105 in the last two minutes |
| studio@demo.test | Admin | Choose Account → Sign in as a seller and open Seller dashboard. Dates are UTC, prices entered in rupees |

Sort by Ending soon. The first three lots close 3, 6 and 9 minutes after the seed transaction starts. The first has a ₹105 reserve. A qualifying late bid adds two minutes. When Sold appears, open My wins and mock Pay Now. Try Arc charger Go and Field camera Air for a mixed cart before anyone bids on the camera. Use Account to choose a buyer or seller flow. Use the seeded admin for local seller review or create a fictional account in the selected role.

In a listing’s bid field, use the arrow buttons or the Up and Down keys to adjust by that auction’s step. The first press on an empty amount fills the current minimum. You can also type a higher amount with up to two decimal places. If another bid raises the minimum while you type, Relay keeps your entry and shows the new minimum.

**Fresh deadlines without erasing data.** While the demo is running, use one of the following commands from another terminal. Each adds 32 new items with new IDs and prints the first three IDs and deadlines. Find the batch under Newest. Names repeat. Existing users, orders, carts in open tabs, bids and deadlines are untouched. Normal startup skips seeding if users exist. The append path requires a confirmation flag, DEMO=yes and database market_demo.

```sh
# Linux runner
DEMO=yes DATABASE_URL=postgres://market@127.0.0.1:5668/market_demo npm run demo:refresh -- --confirm-new-batch
# Compose
docker compose exec web npm run demo:refresh -- --confirm-new-batch
```

## Verification

After npm ci, stop the demo and run **npm run verify**. This builds production Next, starts a fresh private PostgreSQL cluster named market_test plus worker, checks the home route and runs test.mjs against the HTTP server. The temporary test cluster is removed on exit. Never aim tests at a persistent database. No model required.

- Two authenticated requests queue behind a third connection. The test observes database lock waiters, releases the lock, requires 200 and 409, counts stored rows and probes the unique constraint. A separate request waits past expiry.
- Tests cover the floor, leader, increment, extension, winning and failed reserve, repeat and unauthorized payment, mixed-cart rollback, last stock, hybrid races, 12 SSE subscribers, masked history, seller ownership rules and signup. Settlement fixtures advance selected test deadlines in SQL. The recorded walkthrough uses real time.
- With a local Chromium executable, run `CHROME=/path/to/chromium bash local.sh mobile` after the build. This tests 375 px layout, a clock a day ahead and an unreachable model followed by a successful bid. Browser QA uses disposable fixtures and never the Render database.
- With the model running, `CHROME=/path/to/chromium bash local.sh walk` captures two simultaneous browser views with a seller interlude in .local/frames. It takes about 5:40 and uses a new test database. Do not use a personal browser profile. The private video is kept outside Git. Run `CHROME=/path/to/chromium bash local.sh shots` with Ollama running for the desktop and mobile captures. The hero is AI-generated and brand-free.

## Try seller drafting

1. Open **Account → Sign in as a seller**. In the hosted demo, use **Create a seller account** with a fictional `@demo.test` address and a unique demo password. Then open **New listing** from the seller dashboard.
2. In **Draft from product notes**, enter the item name first and one fictional fact per line. Choose **Draft listing**.

   ```text
   Compact USB-C desk charger
   Rated output: 65 W
   USB-C port
   ```

3. Review the source quotes and any omitted line numbers. Choose **Apply selected fields**. Populated fields are unchecked by default. **Undo last suggestion** restores the previous values of fields changed by the last apply action if you have made no later edits to those fields.
4. Verify the final fields and confirm the review checkbox before **Save private draft**. Enter sale terms and structured specs separately. To publish a completed fixed-price draft, reopen it from **Your listings** and choose **Publish listing** after reviewing the public visibility warning.

Hosted MiniLM ranks eligible note lines against the item name. Relay assembles the preview from those lines without generating free-form text. Notes stay on the instance and are excluded from diagnostics. Generating, applying or undoing a suggestion creates no listing. If inference is unavailable, continue editing manually. A short `Retry-After` message appears for early repeats.

Pasted category or tags labels and unsupported claims may appear as omitted line numbers. Review those lines in your notes and enter any verified details manually. Put confirmed input and output wattages on separate labeled lines. Equivalent values are accepted and conflicting or ambiguous ratings prompt clarification. When Relay has no clear category cue, it keeps your selection.

## Local inference

For native use, install Ollama, start `ollama serve` if needed and prefetch `ollama pull qwen2.5:1.5b`. The Node server defaults to http://127.0.0.1:11434. For Compose, start `docker compose --profile ai up -d ollama`, then `docker compose exec ollama ollama pull qwen2.5:1.5b`. The optional model volume persists. Configure MODEL, MODEL_URL and PROVIDER through the shell or Compose environment. See .env.example. Do not input personal data.

After the production build, with the native app stopped and Ollama running, exercise both protocols against the same local model.

```sh
bash local.sh ai
PROVIDER=openai bash local.sh ai
```

The second adapter targets a local OpenAI-compatible /v1/chat/completions endpoint with structured outputs. No key is needed. The default adapter uses /api/generate. Both require Zod-validated JSON. The local seller request has a 45-second deadline. If it fails, keep editing manually. Optional local buyer inference has an eight-second deadline and falls back to verified listing evidence or Unknown.

**Ask Relay** uses public data from the selected listing. It answers listed facts, supported wattage and connector comparisons, and alternatives by category, INR budget, connector, minimum watts and listed color. On a fresh local seed, ask “Can I remove the cord?” on **Loop headphones Max** and expand **Listing details** to see the seller sentence. The persistent public listing has no detachable-cord statement, so it returns **Unknown**. Local Qwen can select a source ID for an ordinary question when the local model is available. Replies identify the model only when it selected a source. If local inference is offline, explicit supported claims still produce a cited answer. The hosted build uses a pinned MiniLM model to rank seller evidence for supported cord and Bluetooth questions. The public Render release `d1cf4685200e7ed272a872b6f1a658d1b2419ce6` was verified on **Loop headphones Max**. “Is this a wired headset?” returned **Yes**, cited “Padded wired over-ear set · Edition 7”, and displayed the MiniLM label. It can answer known facts with a listing citation when the model is missing or busy. It does not send questions to a model API. On **Arc charger Air**, try a 45 W requirement and then 90 W for outcomes against its listed rating.

## How to review the code

1. Read schema.sql and lib/db.mjs. All writers lock the same item via SELECT FOR UPDATE at READ COMMITTED. A separate clock_timestamp() call after locking avoids a stale transaction timestamp. The decision instant must satisfy starts ≤ time < ends. The first bid must reach floor, later bids must reach high + step. Owner, admin and leader cannot bid. An accepted bid with ≤120 seconds remaining adds 120 seconds to the prior deadline. The database also enforces UNIQUE (auction_id, amount_minor).
2. worker.mjs scans every 500 ms and rechecks under lock. It skips extensions and finalized rows. Without a qualifying high bid the item closes with no sale. Otherwise claim decrements the single unit and creates a pending win atomically. Pay Now changes only that buyer’s order. The worker can catch up after restart. The API still rejects late bids if the worker is down.
3. pages/api/[action].ts validates sessions and roles. Checkout sorts IDs before locking, checks price, version and inventory, and commits every line or none. A hybrid is eligible only while live with no accepted bid. A successful claim increments the version, so replaying the old cart conflicts. Each cart line creates a paid order. The client holds fixed-price quantities and single-unit hybrids until navigation away from the app or logout.
4. A single 650 ms timer per active Node process reads one public catalogue plus database time, then broadcasts one SSE frame to all viewers. A cached snapshot handles startup and stale streams. Browser countdowns advance with performance.now(). A stalled feed disables bidding. History refreshes on detail open or version change. This small-catalogue choice bounds recurring SQL independently of viewer count but sends full snapshots. Production should send per-item deltas and use shared invalidation across replicas.

### Implemented schema

The earlier [architecture](docs/ARCHITECTURE.md), [acceptance matrix](docs/ACCEPTANCE.md) and [recording outline](docs/DEMO_PLAN.md) are preserved proposals. This README, the [implementation guide](docs/IMPLEMENTATION.md), and schema.sql describe the build. Auction terms live on items, each paid line is an order, and cart state is client-side.

```mermaid
erDiagram
  users ||--o{ sessions : authenticates
  users ||--o{ items : owns
  users ||--o{ bids : places
  items ||--o{ bids : receives
  users ||--o{ orders : purchases
  items ||--o{ orders : supplies
  users {
    serial id PK
    text email UK
    text password
    text role
  }
  sessions {
    text token PK
    int uid FK
    timestamptz expires
  }
  items {
    serial id PK
    int owner FK
    text title
    text description
    text category
    text tags
    jsonb specs
    text kind
    int price "nullable only for pure auction"
    int stock "nonnegative"
    timestamptz starts
    timestamptz ends "after starts"
    int floor
    int step
    int reserve
    text outcome "nullable"
    int version
  }
  bids {
    serial id PK
    int auction_id FK
    int buyer FK
    int amount_minor "unique within auction"
    timestamptz placed
  }
  orders {
    serial id PK
    int buyer FK
    int item FK "unique where won"
    text title
    int amount
    boolean won
    boolean paid
    timestamptz created
  }
```

All money is integer paise. Positive floor and step, zero reserve means none. Sessions store SHA-256 digests of random tokens. Passwords use salted scrypt. Session cookies are HttpOnly and SameSite Strict, with seven-day server expiry.

### API

Prefix /api. POST requests require application/json and same host for browser origins. Read-only POST actions simplify the small JSON client. Conflicts return 409, invalid payloads 422, missing session 401, forbidden roles 403 and unavailable inference 503.

| Method and action | Scope | Request or response |
| --- | --- | --- |
| GET events, snapshot | Public | SSE or JSON with rows and database time |
| POST history | Public | id → last 30 masked bids |
| POST signup, login | Public | email, password → session |
| POST me, logout | Current session | identity or revoke |
| POST save, edit | Seller or admin owner | fields with optional id and version, or id to read private terms. New saves are private drafts. |
| POST publish | Seller or admin owner | id and saved version of a completed fixed-price draft |
| POST seller-inventory | Seller or admin owner | latest 60 own listings with stock and status |
| POST bid | Buyer | id, amount in paise; Idempotency-Key header |
| POST checkout | Buyer | cart array of id, price, version and quantity |
| POST my-bids | Buyer | Own bid summaries and masked public auction state |
| POST orders, pay | Buyer | own orders including wins, or winning order id |
| POST draft | Seller or admin | notes → editable values, source quotes, and omitted line numbers. Hosted early retries return 429. |
| POST check | Buyer | id, version, question → verdict and cited reason |

## Limits and next week

Legacy gear categories reuse reference artwork; explicitly listed retail colors have separate artwork and stock. No image uploads, proxy bids or real fulfillment. The hosted demo uses a shared, bounded MiniLM worker and limits sign-in and seller drafting attempts. Password recovery, persistent carts, grouped receipts and pagination are outside the demo scope. Next steps are production authentication hardening, transactional migrations, a persistent cart with retry keys, inventory audit logs, per-item streaming and a larger adversarial evidence suite. Test the Compose path on Docker before sharing it as verified.

## Shoppable campaign

Campaign.tsx keeps the artwork metadata and four normalized target centers separate from live product data. Each listingId references the first seed’s stable item ID. To feature another keyboard, change only the Computing slot’s listingId to an available keyboard in this database. Names and availability come from the live catalogue. A missing item, category mismatch, offline feed, sold item or inactive auction removes that link and its marker. Replacing a pictured category requires a matching new image, intrinsic size, alt text, category and measured percentage centers. Never crop the artwork independently of its hit areas.

The photo and text links enter the existing listing view. Reduced motion skips the 195 ms zoom. Run `CHROME=/path/to/chromium bash local.sh campaign` after building for desktop, mobile, keyboard and hash-link checks.

## Reattempt

Bid commands require an Idempotency-Key header, scoped to the authenticated buyer and listing. Retry the same amount and key to retrieve the committed receipt, including after close. A different amount conflicts. The bid, version, deadline and receipt commit together. An unsuccessful transaction leaves the key available. The browser retries one uncertain response with the original key.

Seller evidence presents a separately editable proposal assembled from exact matched lines. Applying the proposal requires review of the final fields before saving. Buyer compatibility checks typed specs and can use an exact description line such as Rated output: 65 W when the spec is missing. Conflicts and ambiguous mentions yield Unknown. See docs/DEMO_PLAN.md for the owner recording.

## Retail assortment and Ask Relay

The demo keeps the original 32 listings and adds ten different products and four separately stocked color variants for a seeded total of 46. The startup seed transaction inserts each new assortment batch once in market_demo with DEMO=yes, including when an existing demo database is opened after updating the source. It preserves previous listing IDs, bids, orders, sessions and deadlines. The migration also runs in disposable market_test. Restart the updated Windows Compose demo with docker compose up --build and retain the existing data volume.

Shop by Category sets the catalogue filter. The featured shelf excludes the four hero IDs and repeated titles, balances sale types and prioritizes the new retail categories. The complete catalogue continues to show every listing that matches the filters. The four objects in the hero have transparent, bounded links with keyboard focus, reduced-motion navigation and descriptive accessible names.

Ask Relay opens from the storefront and listing views. A selected listing and buyer session are required for a compatibility check. The panel shows the returned evidence and model state, and Escape closes it. It only calls the compatibility endpoint.

See docs/HOSTING.md for the standalone host package and docs/ARTWORK.md for bundled artwork provenance.

The main navigation opens active auctions, tagged in-stock fixed-price demo deals, and real support destinations. New retail products have two separately rendered gallery angles. The cart drawer supports fixed-price quantities and single-unit Buy Now, then leads to explicit demo checkout with order references.

### Update an existing Windows Compose demo

Use the updated source in the same Compose project and keep its database volume. From the existing project directory in PowerShell, check docker compose config --volumes against the running project, then run:

```powershell
docker compose up --build -d --force-recreate seed web worker
docker compose logs --tail=40 seed web worker
```

Wait for the seed service to exit successfully and open http://127.0.0.1:3000. Refresh the browser. An untouched upgraded demo has 46 listings and a seller sign-in option under Account. Existing sales and previous batch additions may affect the visible total. The seed adds the new retail listings once and preserves original IDs, sessions, bids and orders. Keep the existing database volume. If using a different directory, match the old Compose project name explicitly with -p on every command to keep using the same volume.

The Sign in as a seller entry uses existing seller accounts. The local demo credentials are in the account table above. Buyer accounts retain buyer permissions.

Guests can use the storefront, filters, quick search and listing details before opening Account. Signing in from a listing returns to that listing without submitting a bid or purchase. Seller sign-in opens the seller editor only for a verified seller role.

Ask Relay answers confirmed product facts from the current listing, including its listed color and stock. Compatibility answers use readable sentences and a Listing details disclosure. Suggestions use in-stock fixed-price listings in the current category, exclude the current item, and support INR budgets, supported connectors, minimum watts and listed colors. Photos do not establish variants or specs.

My Bids groups the signed-in buyer's history by listing and shows their bid, the public highest amount and auction status. Wins is inside My Bids and retains mock Pay Now. Orders remains separate.

Selected fixed-price styles have independently stocked colors. The color buttons open the exact listing and show in-stock or sold-out status. Checkout snapshots the confirmed color and listing category into new orders. Older records may omit color. The showroom images are synthetic studio renders with both angles based on the same object.
