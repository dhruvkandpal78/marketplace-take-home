export const supportTopics = [
  [
    "Shipping and returns",
    "Free shipping and 30-day returns are illustrative demo policies. Relay does not ship physical goods or process returns.",
  ],
  [
    "Auction timing",
    "The countdown uses server time. A valid bid in the final two minutes adds two minutes. The reserve must be met for a winner to receive a payment action.",
  ],
  [
    "Demo payments",
    "Checkout and Pay Now record demo orders. No payment details or real funds are collected.",
  ],
  [
    "Ask Relay",
    "Open a listing to ask about its supported compatibility details. Relay shows its evidence when available. If the local model is unavailable, check the listing specifications.",
  ],
  [
    "Getting help",
    "The demo guide is available 24/7 on this page. Live staff support is outside the demo.",
  ],
];
export default function Support({ company = false }: { company?: boolean }) {
  return (
    <section className="support-page">
      <h1>{company ? "About Relay" : "Support"}</h1>
      {company ? (
        <p>
          Relay is a synthetic marketplace for exploring fixed-price listings,
          live auctions and evidence-based product compatibility.
        </p>
      ) : (
        <div>
          {supportTopics.map(([title, text]) => (
            <details key={title}>
              <summary>{title}</summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
