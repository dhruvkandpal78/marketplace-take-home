import { useState } from "react";

const services = [
  { icon: "truck", title: "Free Shipping", text: "Illustrative demo policy" },
  { icon: "shield", title: "30-Day Returns", text: "Illustrative demo policy" },
  { icon: "headset", title: "24-hour Support", text: "Self-serve FAQs" },
  { icon: "wallet", title: "Secure Payments", text: "Demo only · no charge" },
];
const iconPaths = {
  truck:
    "M2 5h13v12H2z M15 9h4l3 4v4h-7 M5 17a2 2 0 1 0 4 0 M16 17a2 2 0 1 0 4 0",
  shield: "M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M8.5 12l2.3 2.3 4.7-5",
  headset:
    "M4 13v-2a8 8 0 0 1 16 0v2 M4 12h3v7H4a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z M20 12h-3v7h3a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2z",
  wallet:
    "M19 9V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V9z M3 7h16 M21 11h-6a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h6 M16 14h.01",
};
function ServiceIcon({ icon }: { icon: string }) {
  return (
    <svg
      className="service-icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[icon as keyof typeof iconPaths]} />
    </svg>
  );
}

export default function RelayFooter({
  shop,
  open,
  seller,
  isSeller,
}: {
  shop: (tab: string) => void;
  open: (tab: string) => void;
  seller: () => void;
  isSeller: boolean;
}) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="footer-surface">
      <aside className="services-band" aria-label="Illustrative demo services">
        <div className="footer-width services-grid">
          {services.map((service) =>
            service.icon === "headset" ? (
              <button
                key={service.icon}
                className="service-point service-help"
                onClick={() => open("Support")}
              >
                <ServiceIcon icon={service.icon} />
                <span>
                  <strong>{service.title}</strong>
                  <small>{service.text}</small>
                </span>
              </button>
            ) : (
              <div key={service.icon} className="service-point">
                <ServiceIcon icon={service.icon} />
                <div>
                  <strong>{service.title}</strong>
                  <small>{service.text}</small>
                </div>
              </div>
            ),
          )}
        </div>
      </aside>
      <div className="footer-width community-wrap">
        <section className="community-band" aria-labelledby="community-title">
          <span className="community-icon" aria-hidden>
            ➤
          </span>
          <div className="community-copy">
            <h2 id="community-title">Join the Relay community</h2>
            <p>
              Try the newsletter form. This demo sends no email and keeps no
              address.
            </p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              event.currentTarget.reset();
              setConfirmed(true);
            }}
          >
            <label className="visually-hidden" htmlFor="community-email">
              Email address
            </label>
            <input
              id="community-email"
              type="email"
              placeholder="Your email address"
              required
              onChange={() => setConfirmed(false)}
            />
            <button type="submit">Subscribe</button>
          </form>
          {confirmed && (
            <p className="community-feedback" role="status">
              Demo confirmed. No email was sent or saved.
            </p>
          )}
        </section>
      </div>
      <footer className="relay-footer">
        <div className="footer-width footer-columns">
          <div className="footer-brand">
            <button className="logo" onClick={() => shop("Market")}>
              Relay
            </button>
            <p>A place to discover, bid on and buy everyday gear.</p>
          </div>
          <div>
            <b>Shop</b>
            <button onClick={() => shop("Market")}>Browse catalogue</button>
            <button onClick={() => shop("Live Auctions")}>Live Auctions</button>
            <button onClick={() => shop("Deals")}>Deals</button>
          </div>
          <div>
            <b>Company</b>
            <button onClick={() => open("Company")}>About Relay</button>
            <button onClick={seller}>
              {isSeller ? "Seller workspace" : "Seller sign-in"}
            </button>
          </div>
          <div>
            <b>Support</b>
            <button onClick={() => open("Support")}>
              Frequently asked questions
            </button>
            <button onClick={() => open("Support")}>Demo guide</button>
          </div>
          <div className="footer-help">
            <b>Using Relay</b>
            <p>
              Get help with auction timing, product questions and demo checkout.
            </p>
            <button onClick={() => open("Support")}>Open help centre →</button>
          </div>
        </div>
        <div className="footer-width footer-base">
          <small>© {new Date().getFullYear()} Relay. Demo marketplace.</small>
          <div>
            <button onClick={() => open("Support")}>Demo policies</button>
            <button onClick={() => open("Company")}>About this demo</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
