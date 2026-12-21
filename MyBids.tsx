type PersonalBid = { amount: number; placed: string };
export type BidSummary = {
  id: number;
  title: string;
  deadline: string;
  status: string;
  latest: number;
  high: number;
  history: PersonalBid[];
};
const price = (amount: number) =>
  "₹" + (amount / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });

export default function MyBids({
  bids,
  loading,
  error,
  open,
}: {
  bids: BidSummary[];
  loading: boolean;
  error: string;
  open: (id: number) => void;
}) {
  return (
    <section className="my-bids">
      <h2>My Bids</h2>
      {loading && <p role="status">Loading your bids…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && bids.length === 0 && (
        <p>
          You haven’t placed any bids yet. Browse Live Auctions to find an item.
        </p>
      )}
      {bids.map((bid) => (
        <article key={bid.id}>
          <div className="row">
            <h3>{bid.title}</h3>
            <strong>{bid.status}</strong>
          </div>
          <dl className="bid-summary">
            <div>
              <dt>Your latest bid</dt>
              <dd>{price(bid.latest)}</dd>
            </div>
            <div>
              <dt>Highest bid</dt>
              <dd>{price(bid.high)}</dd>
            </div>
            <div>
              <dt>Deadline</dt>
              <dd>
                <time dateTime={bid.deadline}>
                  {new Date(bid.deadline).toLocaleString()}
                </time>
              </dd>
            </div>
          </dl>
          <details>
            <summary>Your bid history ({bid.history.length})</summary>
            <ul>
              {bid.history.map((entry) => (
                <li key={entry.amount}>
                  {price(entry.amount)} ·{" "}
                  <time dateTime={entry.placed}>
                    {new Date(entry.placed).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          </details>
          <button className="outline" onClick={() => open(bid.id)}>
            View listing
          </button>
        </article>
      ))}
    </section>
  );
}
