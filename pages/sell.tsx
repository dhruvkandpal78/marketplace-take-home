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
            <h1>From product notes to a listing you’re ready to publish.</h1>
            <p className="seller-summary">
              Set a fixed price or run an auction. Review every product claim
              and choose the terms before your listing goes live.
            </p>
            <a className="seller-primary" href="/#seller">
              Open seller workspace <span aria-hidden="true">→</span>
            </a>
            <p className="seller-caption">
              Use an existing seller account. A buyer account cannot publish
              listings.
            </p>
          </div>
          <div className="seller-checklist" aria-labelledby="seller-flow-title">
            <h2 id="seller-flow-title">Your listing checklist</h2>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <strong>Describe the item</strong>
                  <small>Start with its name, condition, and specs.</small>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>Choose the sale terms</strong>
                  <small>
                    Set a price, or choose a floor, reserve, and auction
                    deadline.
                  </small>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>Review and publish</strong>
                  <small>
                    Check the listing yourself before saving. AI assistance is
                    optional.
                  </small>
                </div>
              </li>
            </ol>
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
