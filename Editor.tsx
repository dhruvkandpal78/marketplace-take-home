import categories from "./lib/categories.json";
import { useState } from "react";

type AppliedSuggestion = { suggestion: unknown; fields: string[] };
type SuggestionUndo = {
  previous: AppliedSuggestion | null;
  values: Record<string, string>;
};

export default function Editor({
  initial,
  run,
  done,
  pending = false,
  published,
}) {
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
  const [savedFields] = useState(() => JSON.stringify([f, specs]));
  const isPublic = initial.id && !initial.demo_private;
  const hasUnsavedChanges = savedFields !== JSON.stringify([f, specs]);
  const [notes, write] = useState("");
  const [invalidSpecs, setInvalidSpecs] = useState(false);
  const [refs, show] = useState<any>(null);
  const [used, setUsed] = useState<AppliedSuggestion | null>(null);
  const [undo, setUndo] = useState<SuggestionUndo | null>(null);
  const [choices, setChoices] = useState<Record<string, { current: string; include: boolean }>>({});
  const [draftError, setDraftError] = useState<{ notes: string; message: string } | null>(null);
  const [approved, approve] = useState("");
  const current = JSON.stringify([notes, f, specs]);
  const suggestedFields = refs
    ? ["title", "description", "category", "tags"].filter(
        (key) => refs.values[key],
      )
    : [];
  const selectedFields = suggestedFields.filter((key) => {
    if (f[key] === refs.values[key]) return false;
    const choice = choices[key];
    return choice?.current === f[key] ? choice.include : !f[key];
  });
  const change = (key, value) => {
    if (value === f[key]) return;
    set((fields) => ({ ...fields, [key]: value }));
    setUndo((last) => {
      if (!last || !Object.hasOwn(last.values, key)) return last;
      const { [key]: edited, ...values } = last.values;
      return { ...last, values };
    });
  };
  return (
    <section aria-busy={pending}>
      <h2>{initial.id ? "Edit listing" : "New listing"}</h2>
      <label>
        Draft from product notes · item name first, then one fact per line
        <textarea
          rows={5}
          maxLength={1200}
          value={notes}
          placeholder={
            "Compact desk charger\n65 W output\nUSB-C port\nMatte black finish"
          }
          onChange={(e) => {
            write(e.target.value);
            show(null);
            setDraftError(null);
          }}
        />
      </label>
      <button
        disabled={pending || !notes.trim()}
        onClick={() => {
          show(null);
          setChoices({});
          setDraftError(null);
          run(
            "draft",
            { notes },
            (r) => show({ ...r, notes }),
            (message) => setDraftError({ notes, message }),
          );
        }}
      >
        Draft listing
      </button>
      {draftError?.notes === notes && <p role="status">{draftError.message}</p>}
      {refs && refs.notes === notes && (
        <aside>
          {refs.descriptionMode === "generated"
            ? `${refs.model} · generated description · source notes`
            : refs.descriptionMode === "source-only"
              ? "Source-only draft · generated description unavailable"
              : `${refs.model} · source notes`}
          {refs.refs.map((x) => (
            <div key={x.key + ":" + x.line}>
              L{x.line} · {x.quote}
              {used?.suggestion === refs &&
              used.fields.includes(x.key) &&
              f[x.key] !== refs.values[x.key]
                ? " (edited, recheck manually)"
                : ""}
            </div>
          ))}
          {refs.omittedLines.length > 0 && (
            <p>
              Lines omitted from this suggestion: {refs.omittedLines.join(", ")}.
              Check those notes and add any verified details manually.
            </p>
          )}
          <fieldset style={{ minWidth: 0, overflowWrap: "anywhere" }}>
            <legend>Choose which suggested fields to apply</legend>
            {suggestedFields.map((key) => (
              <div key={key}>
                <label>
                  <input
                    type="checkbox"
                    style={{ width: "auto", display: "inline" }}
                    checked={selectedFields.includes(key)}
                    disabled={pending || f[key] === refs.values[key]}
                    aria-describedby={`suggested-${key}`}
                    onChange={(e) =>
                      setChoices({
                        ...choices,
                        [key]: { current: f[key], include: e.target.checked },
                      })
                    }
                  />{" "}
                  Use suggested {key}
                </label>
                <p id={`suggested-${key}`}>{refs.values[key]}</p>
              </div>
            ))}
          </fieldset>
          <button
            disabled={pending || selectedFields.length === 0}
            onClick={() => {
              const selectedValues = Object.fromEntries(
                selectedFields.map((key) => [key, refs.values[key]]),
              );
              setUndo({
                previous: used,
                values: Object.fromEntries(selectedFields.map((key) => [key, f[key]])),
              });
              set((fields) => ({ ...fields, ...selectedValues }));
              setUsed({ suggestion: refs, fields: selectedFields });
              setChoices({});
              approve("");
            }}
          >
            Apply selected fields
          </button>
        </aside>
      )}
      {undo && used && Object.keys(undo.values).length > 0 && (
        <button
          disabled={pending}
          onClick={() => {
            const editedFields = used.fields.filter(
              (key) => !Object.hasOwn(undo.values, key),
            );
            set((fields) => ({ ...fields, ...undo.values }));
            setUsed(editedFields.length ? { ...used, fields: editedFields } : undo.previous);
            setUndo(null);
            setChoices({});
            approve("");
          }}
        >
          Undo last suggestion
        </button>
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
              disabled={k === "kind" && isPublic}
              onChange={(e) =>
                k === "category"
                  ? change(k, e.target.value)
                  : set({ ...f, kind: e.target.value, stock: 1, price: 30000 })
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
          <input
            value={specs}
            aria-invalid={invalidSpecs}
            aria-describedby={invalidSpecs ? "seller-invalid-specs" : undefined}
            onChange={(e) => {
              edit(e.target.value);
              setInvalidSpecs(false);
            }}
          />
          {invalidSpecs && (
            <small id="seller-invalid-specs" role="alert">
              Use a JSON object, for example {'{"watts":65}'}.
            </small>
          )}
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
      {isPublic && (
        <p>Saved changes will be visible on the public marketplace.</p>
      )}
      <button
        disabled={pending || (used && approved !== current)}
        onClick={() => {
          const { id, version, owner, outcome, demo_private, ...fields } = f;
          let parsed;
          try {
            parsed = JSON.parse(specs);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
              throw new Error("object required");
          } catch {
            setInvalidSpecs(true);
            return;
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
        {isPublic ? "Save listing" : "Save private draft"}
      </button>
      {initial.demo_private && (
        <div>
          <p id="publication-warning">
            Publishing makes the saved listing visible to anyone on the public
            marketplace. Use fictional details only.
            {initial.kind !== "fixed" &&
              " The auction schedule and accepted bids will be public. Buyers can bid once the auction starts."}
            {initial.kind === "hybrid" &&
              " Buyers can also use Buy Now while the auction is live and before the first bid."}
          </p>
          {hasUnsavedChanges && <p>Save your changes before publishing.</p>}
          <button
            aria-describedby="publication-warning"
            disabled={pending || hasUnsavedChanges}
            onClick={() =>
              run(
                "publish",
                { id: initial.id, version: initial.version },
                published,
              )
            }
          >
            Publish listing
          </button>
        </div>
      )}
    </section>
  );
}
