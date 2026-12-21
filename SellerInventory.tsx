import { useEffect, useState } from "react";

export type OwnedListing = {
  id: number;
  title: string;
  category: string;
  kind: "fixed" | "hybrid" | "auction";
  stock: number;
  status: string;
};

export default function SellerInventory({
  load,
  revision,
  edit,
}: {
  load: () => Promise<{ listings: OwnedListing[] }>;
  revision: number;
  edit: (id: number) => void;
}) {
  const [state, set] = useState<{
    rows: OwnedListing[];
    loading: boolean;
    error: boolean;
  }>({ rows: [], loading: true, error: false });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    set((prev) => ({ ...prev, loading: true, error: false }));
    load().then(
      ({ listings }) =>
        active && set({ rows: listings, loading: false, error: false }),
      () => active && set({ rows: [], loading: false, error: true }),
    );
    return () => {
      active = false;
    };
  }, [revision, attempt, load]);
  return (
    <section className="seller-stock" aria-labelledby="seller-stock-title">
      <h2 id="seller-stock-title">Your listings</h2>
      {state.loading && !state.rows.length && (
        <p role="status">Loading listings…</p>
      )}
      {state.error && (
        <>
          <p role="status">Could not load your listings.</p>
          <button className="outline" onClick={() => retry(attempt + 1)}>
            Retry
          </button>
        </>
      )}
      {!state.loading && !state.error && !state.rows.length && (
        <p>No listings yet. Use New listing to add your first item.</p>
      )}
      {state.rows.length > 0 && (
        <ul>
          {state.rows.map((row) => (
            <li key={row.id}>
              <div>
                <strong>{row.title}</strong>
                <small>
                  {row.category} ·{" "}
                  {row.kind === "hybrid"
                    ? "Auction + Buy Now"
                    : row.kind === "fixed"
                      ? "Fixed price"
                      : "Auction"}{" "}
                  · {row.status}
                </small>
              </div>
              <button
                className="outline"
                onClick={() => edit(row.id)}
                aria-label={`Edit ${row.title} (#${row.id})`}
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
