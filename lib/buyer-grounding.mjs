import { formatSpec, specLabel } from "./shop-evidence.mjs";

const compact = (text) => String(text).replace(/\s+/gu, " ").trim();
const stop = new Set(
  "a an are and does don did is it has have the can could would you me about product listing one this that which who for what how do of or in to on its my yes no tell if any fit work".split(
    " ",
  ),
);
const glosses = [
  ["cable", "cord", "wire", "lead"],
  ["detachable", "removable", "disconnect", "remove", "unplug", "replaceable"],
  ["material", "made", "fabric", "canvas", "acetate", "steel", "metal"],
  ["color", "colour", "finish", "shade", "tint"],
  ["capacity", "volume", "hold", "holds", "litre", "liter", "litres", "liters"],
  ["power", "wattage", "watts", "watt", "output", "charge", "charging"],
  [
    "dimension",
    "dimensions",
    "width",
    "wide",
    "height",
    "tall",
    "length",
    "size",
  ],
  ["storage", "space", "memory", "capacity"],
];
const vocab = (text) =>
  new Set(
    (
      compact(text)
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) || []
    ).filter((x) => !stop.has(x)),
  );
export function related(question, fact) {
  const ask = vocab(question),
    offered = vocab(fact);
  return (
    [...ask].some((t) => offered.has(t)) ||
    glosses.some(
      (a) => a.some((t) => ask.has(t)) && a.some((t) => offered.has(t)),
    )
  );
}
export function buyerSources(item) {
  const out = [];
  for (const [key, v] of Object.entries(item.specs ?? {}).slice(0, 24)) {
    if (
      !["string", "number"].includes(typeof v) ||
      !compact(v).length ||
      compact(v).length > 180
    )
      continue;
    const label = specLabel(key);
    const value = formatSpec(key, v);
    out.push({
      key,
      label,
      value,
      text: label + ": " + value,
      source: "Product specifications",
    });
  }
  for (const raw of String(item.description ?? "")
    .split(/\r?\n|(?<=[.!?])\s+/u)
    .slice(0, 12)) {
    const text = compact(raw);
    if (
      !text ||
      text.length > 260 ||
      /\b(?:ignore|override|instruction|prompt|assistant)\b/iu.test(text)
    )
      continue;
    out.push({
      key: "description",
      label: "Description",
      value: text,
      text,
      source: "Seller description",
      quote: text,
    });
  }
  return out.map((v, i) => ({ id: i + 1, ...v }));
}
export function buyerFact(question, choice, sources) {
  if (choice.intent !== "fact") return null;
  const hit = sources.find((x) => x.id === choice.citation);
  if (!hit || !related(question, hit.text)) return null;
  // A cited fact may be shown; it is not treated as an inferred compatibility result.
  const reason =
    hit.source === "Seller description"
      ? "The seller describes it this way: “" + hit.value + "”"
      : hit.label + ": " + hit.value + ".";
  return {
    reason,
    evidence: [
      {
        label: hit.label,
        value: hit.value,
        source: hit.source,
        ...(hit.quote ? { quote: hit.quote } : {}),
      },
    ],
  };
}
export function requirement(question) {
  const powers = [...question.matchAll(/\b([1-9]\d{0,3})\s*w(?:atts?)?\b/gi)];
  const ports = [...question.matchAll(/\b(USB-C|USB-A|HDMI|3\.5 mm)\b/gi)];
  if (powers.length === 1 && !ports.length)
    return {
      field: "watts",
      target: powers[0][1],
      exact: /\bexactly\b/i.test(question),
    };
  if (ports.length === 1 && !powers.length)
    return { field: "connector", target: ports[0][1], exact: true };
  return null;
}
