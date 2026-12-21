# Relay Marketplace

[Open the public demo](https://relay-marketplace-demo.onrender.com/) · [Implementation and data model](docs/IMPLEMENTATION.md) · [Render setup](docs/RENDER_DEMO.md)

Relay is a demo marketplace for fixed-price listings, live auctions, and listings that support both. The public storefront includes 13 categories, image galleries, select color variants, a cart drawer, Ask Relay, seller sign-in, and buyer bid and order history. No payment is processed.

## Try it

Browse without an account. To try checkout or bidding, create a fictional buyer account ending in `@demo.test`; do not reuse a real password or enter personal information. Seller access is separate. The deployed application code is commit [`d75127a`](https://github.com/dhruvkandpal78/marketplace-take-home/commit/d75127a37348883665ffa2d16ff7c8afb683bb38); documentation may change independently. The free Render service can take time to wake, and its demo database is temporary. Hosted LLM inference is off.

## Run locally

Use non-root Linux x64 with Node 24, npm, Bash, and curl. Keep ports 3000 and 5668 free.

```sh
npm ci
npm run demo
```

Open `http://127.0.0.1:3000`. The isolated local seed has buyers `maya@demo.test` and `leo@demo.test`, and seller `studio@demo.test`, using the local-only password `counterpoint`. Shared buyer passwords do **not** work on the public demo. The Docker Compose files are an alternative setup, not part of the verification below.

To enable local inference, start Ollama and run `ollama pull qwen2.5:1.5b`. The app defaults to the local endpoint. See `.env.example` for provider settings. Bidding, checkout, product facts and supported recommendation filters do not require a model.

## Verification

```sh
# Stop the local demo first so the test ports are free.
npm run build
bash local.sh test
```

Both commands passed on Node **24.24.0** for the released application code. The PostgreSQL suite covered an equal-bid race, server deadline checks and extension, settlement, checkout and stock races, shared SSE updates, bid receipt replay (including after closure), and variant orders. On Render, the deploy succeeded on Node **24.17.0**; the unauthenticated homepage showed the newer storefront and all 13 category images loaded. This release check did not run Docker or the model provider.

The earlier architecture and acceptance files are historical proposals. Use [the current implementation guide](docs/IMPLEMENTATION.md) for the shipped behavior. The first working baseline was imported in one commit; later deployment and storefront changes are separate commits.
