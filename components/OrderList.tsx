import Art from "../Art";

export type Order = {
  category?: string;
  listing_color?: string;
  id: number;
  title: string;
  amount: number;
  paid: boolean;
  won: boolean;
};

export default function OrderList({
  orders,
  wins,
  money,
  pay,
}: {
  orders: Order[];
  wins: boolean;
  money: (amount: number) => string;
  pay: (id: number) => void;
}) {
  return (
    <section>
      <h2>{wins ? "Auction wins" : "Orders"}</h2>
      {!orders.some((o) => !wins || o.won) && <p>Nothing here yet.</p>}
      {orders
        .filter((o) => !wins || o.won)
        .map((o) => (
          <div className="line" key={o.id}>
            <div className="order-product">
              {o.category ? (
                <Art category={o.category} title={o.title} decorative />
              ) : (
                <span
                  role="img"
                  aria-label="Product image unavailable"
                  className="order-image-fallback"
                >
                  —
                </span>
              )}
              <div>
                <strong>{o.title}</strong>
                {o.listing_color && <p>Color: {o.listing_color}</p>}
                <small>Order reference #{o.id}</small>
              </div>
            </div>
            <strong>{money(o.amount)}</strong>
            {o.paid ? (
              <b>Paid · demo</b>
            ) : (
              <button onClick={() => pay(o.id)}>Pay Now · mock</button>
            )}
          </div>
        ))}
    </section>
  );
}
