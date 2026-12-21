import categories from "./lib/categories.json";
import { useState } from "react";
export default function Editor({ initial, run, done }) {
  const [f, set] = useState<any>({
    title: "",
    description: "",
    category: "Power",
    tags: "",
    specs: {},
    kind: "fixed",
    stock: 1,
    price: 30000,
    starts: new Date().toISOString(),
    ends: new Date(Date.now() + 3600000).toISOString(),
    floor: 10000,
    step: 500,
    reserve: 0,
    ...initial,
  });
  const [specs, edit] = useState(JSON.stringify(initial.specs || {}));
  const [notes, write] = useState("");
  const [refs, show] = useState<any>(null);
  const [used, setUsed] = useState(false);
  const [approved, approve] = useState("");
  const current = JSON.stringify([notes, f, specs]);
  const change = (key, value) => set({ ...f, [key]: value });
  return (
    <section>
      <h2>{initial.id ? "Edit listing" : "New listing"}</h2>
      <label>
        Seller Listing Evidence Check · one fact per line
        <textarea
          rows={5}
          value={notes}
          placeholder={
            "Title: Orbit charger\nDescription: Compact 65 W adapter\nCategory: Power\nTags: USB-C"
          }
          onChange={(e) => {
            write(e.target.value);
            show(null);
          }}
        />
      </label>
      <button
        onClick={() =>
          run("draft", { notes }, (r) => {
            show({ ...r, notes });
          })
        }
      >
        Check evidence
      </button>
      {refs && refs.notes === notes && (
        <aside>
          {refs.model} · source notes
          {refs.refs.map((x) => (
            <div key={x.key}>
              L{x.line} · {x.quote}
              {f[x.key] !== refs.values[x.key]
                ? " (edited, recheck manually)"
                : ""}
            </div>
          ))}
          <h3>Editable suggestion</h3>
          <p>{refs.values.title}</p>
          <p>{refs.values.description}</p>
          <button
            onClick={() => {
              set({ ...f, ...refs.values });
              setUsed(true);
              approve("");
            }}
          >
            Use editable suggestion
          </button>
        </aside>
      )}
      <div className="fields">
        {["title", "description", "tags"].map((k) => (
          <label key={k}>
            {k}
            <input value={f[k]} onChange={(e) => change(k, e.target.value)} />
          </label>
        ))}
        {Object.entries({
          category: categories,
          kind: ["fixed", "auction", "hybrid"],
        }).map(([k, v]) => (
          <label key={k}>
            {k}
            <select
              value={f[k]}
              onChange={(e) =>
                set({
                  ...f,
                  [k]: e.target.value,
                  ...(k === "kind" ? { stock: 1, price: 30000 } : {}),
                })
              }
            >
              {v.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Specs (JSON)
          <input value={specs} onChange={(e) => edit(e.target.value)} />
        </label>
        {(f.kind === "fixed"
          ? ["price", "stock"]
          : [
              ...(f.kind === "hybrid" ? ["price"] : []),
              "floor",
              "step",
              "reserve",
            ]
        ).map((k) => (
          <label key={k}>
            {k === "floor" ? "Starting price" : k === "step" ? "Increment" : k}
            {k !== "stock" ? " (₹)" : ""}
            <input
              type="number"
              step=".01"
              value={f[k] / (k === "stock" ? 1 : 100)}
              onChange={(e) =>
                change(
                  k,
                  Math.round(+e.target.value * (k === "stock" ? 1 : 100)),
                )
              }
            />
          </label>
        ))}
        {f.kind !== "fixed" &&
          ["starts", "ends"].map((k) => (
            <label key={k}>
              {k} UTC
              <input
                type="datetime-local"
                value={f[k].slice(0, 16)}
                onChange={(e) =>
                  e.target.value &&
                  change(k, new Date(e.target.value + "Z").toISOString())
                }
              />
            </label>
          ))}
      </div>
      {used && (
        <label>
          <input
            type="checkbox"
            style={{ width: "auto", display: "inline" }}
            checked={approved === current}
            onChange={(e) => approve(e.target.checked ? current : "")}
          />{" "}
          I reviewed the final fields and verified the product claims.
        </label>
      )}
      <button
        disabled={used && approved !== current}
        onClick={() => {
          const { id, version, owner, outcome, ...fields } = f;
          let parsed;
          try {
            parsed = JSON.parse(specs);
          } catch {
            return alert("Check specs JSON");
          }
          run(
            "save",
            {
              id,
              version,
              fields: {
                ...fields,
                specs: parsed,
                price: f.kind === "auction" ? null : f.price,
              },
            },
            done,
          );
        }}
      >
        Save listing
      </button>
    </section>
  );
}
