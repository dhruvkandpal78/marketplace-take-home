import Head from "next/head";

export default function SellerLanding() {
  return (
    <>
      <Head>
        <title>Sell on Relay | Seller Workspace</title>
        <meta
          name="description"
          content="Open Relay’s seller workspace to prepare listings and manage fixed prices or auctions."
        />
      </Head>
      <header className="seller-topbar">
        <a href="/" className="seller-wordmark">
          Relay
        </a>
        <a href="/">Browse the market</a>
      </header>
      <main className="seller-landing">
        <section className="seller-hero">
          <div>
            <p className="seller-eyebrow">Relay / Seller workspace</p>
            <h1>Sell on Relay</h1>
            <p className="seller-summary">
              Save a private draft and publish a listing when it’s ready.
            </p>
            <a className="seller-primary" href="/#seller">
              Sign in as a seller <span aria-hidden="true">→</span>
            </a>
            <p className="seller-caption">
              Sign in or create a seller account.
            </p>
          </div>
          <div className="seller-checklist" aria-labelledby="seller-flow-title">
            <h2 id="seller-flow-title">How to list an item</h2>
            <ol className="listing-steps" role="list">
              <li>
                <span className="step-number" aria-hidden="true">1</span>
                <div>
                  <strong>Add your item details</strong>
                  <p>Enter the item name, condition, and key specs.</p>
                </div>
              </li>
              <li>
                <span className="step-number" aria-hidden="true">2</span>
                <div>
                  <strong>Set your price</strong>
                  <p>
                    Set a fixed price and quantity, or configure an auction
                    schedule and terms.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-number" aria-hidden="true">3</span>
                <div>
                  <strong>Review and publish</strong>
                  <p>Open the saved draft, review your fictional details, and choose Publish listing to make it public.</p>
                </div>
              </li>
            </ol>
            <style jsx>{`
              .listing-steps li {
                display: grid;
                grid-template-columns: 1.75rem minmax(0, 1fr);
                align-items: start;
                gap: 0.75rem;
              }
              .listing-steps .step-number {
                display: grid;
                place-items: center;
                inline-size: 1.75rem;
                block-size: 1.75rem;
                border: 1px solid var(--edge);
                border-radius: 50%;
                white-space: nowrap;
                overflow-wrap: normal;
                font-variant-numeric: tabular-nums;
              }
              .listing-steps strong {
                display: block;
                font-size: 1rem;
                line-height: 1.4;
              }
              .listing-steps p {
                margin: 0.25rem 0 0;
                color: var(--muted);
                font-size: 0.875rem;
                line-height: 1.55;
                text-transform: none;
                letter-spacing: normal;
              }
            `}</style>
          </div>
        </section>
        <section className="seller-limits">
          <h2>Demo marketplace</h2>
          <p>
            Use fictional listings only. Checkout and winning-bid payments are
            simulated.
          </p>
        </section>
      </main>
    </>
  );
}
