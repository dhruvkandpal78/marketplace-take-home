# Relay on Render Free
The hosted demo uses a public catalogue and fictional buyer and seller accounts ending in `@demo.test`. Use a unique demo password. Buyer accounts can place simulated bids and orders. Self-serve sellers can use the manual editor for up to 10 private fictional listings per account. Only their owner can access these listings, and they never enter the public catalogue or auction settlement. The preconfigured studio admin retains access to its own public listings.

The single hosted process allows up to 48 authentication attempts per minute across all visitors. The database holds up to 500 accounts through self-serve signup and up to 10 active sessions per account. These are shared demo limits. PostgreSQL accepts internal connections only. Payments are simulated. With `RELAY_HOSTED_DEMO=yes`, the candidate’s build hook prepares public, revision-pinned [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/826711e54e001c83835913827a843d8dd0a1def9) assets. The download verifies SHA-256 checksums before installing the files. The ONNX worker runs on the same instance and does not use a model API. The hosted seller editor is manual for self-serve sellers and the configured `MODEL_URL` remains disabled. The separate local app supports Ollama.

The 23 MB quantized model is loaded on demand, with one request allowed at a time. Inference has a four-second cold and 1.2-second warm deadline. If the assets are unavailable, the model process stalls, or another request is running, Ask Relay uses current listing evidence or returns Unknown. [Render Free](https://render.com/docs/compute-plans) provides 0.1 CPU and 512 MB RAM. The service [can sleep and take about a minute to wake](https://render.com/docs/faq#why-is-my-free-service-sometimes-slow-to-respond). PostgreSQL accepts internal connections only and the free database expires.

## Verify a release

Deploy the exact approved candidate commit with automatic deploys off. Keep the existing synthetic database and fictional accounts. Use the blueprint’s build and start commands and confirm that build logs report prepared model assets. After `/healthz` returns success, sign in as a fictional buyer and open **Loop headphones Max**. Ask **Does the cord come off?** and expect the exact seller quote and the `all-MiniLM-L6-v2` label. Ask about underwater use and expect **Unknown**. On **Arc charger Air**, check 45 W and 90 W. Record the deployed commit, a cold and warm result, and instance memory during the smoke test. This smoke test is pending until a candidate is deployed.

To reproduce the hosted-mode checks on a disposable local database:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
node tools/prepare-buyer-model.mjs
npm run build
bash local.sh ask-hosted
```

For the fallback replay, temporarily move `.local/buyer-model` out of the way, run `RELAY_TEST_MODEL_OFFLINE=yes bash local.sh ask-hosted`, and restore the directory. The browser script uses local fixture credentials and must not be pointed at the public demo.
