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
// Match supported questions to explicit seller claims. Keep the claim verbatim
// and treat contradictory claims as unresolved.
const claims = [
  {
    question:
      /^(?:is (?:this|it) a wired (?:(?:over-ear|on-ear) )?headset|are these wired headphones|is (?:this headset|the headset|it) wired|are (?:these|the) headphones wired)$/i,
    yes: /^(?:padded wired over-ear set(?: · Edition [1-9]\d*)?|(?:this|the) headset is wired|(?:these|the) headphones are wired)[.!]?$/i,
    no: /^(?:(?:this|the) headset is (?:not wired|wireless only)|(?:these|the) headphones are (?:not wired|wireless only))[.!]?$/i,
  },
  {
    question:
      /^(?:can i (?:remove|detach) (?:the |its )?(?:cable|cord)|(?:is|are) (?:the |its )?(?:cable|cord) (?:detachable|removable))$/i,
    paraphrase:
      /^(?:(?:can|could) i (?:unplug|disconnect|detach|remove) (?:the |its )?(?:lead|wire|cord|cable)|does (?:the |its )?(?:lead|wire|cord|cable) (?:come off|detach|unplug|disconnect)|is (?:the |its )?(?:lead|wire|cord|cable) (?:detachable|removable))$/i,
    yes: /^(?:the (?:headset|headphones|device) (?:comes? with|has|have) a (?:detachable|removable) (?:cable|cord)|the (?:cable|cord) is (?:detachable|removable))[.!]?$/i,
    no: /^(?:the (?:cable|cord) is (?:fixed|non-detachable|not (?:detachable|removable))|the (?:headset|headphones|device) (?:has|have) a (?:fixed|non-detachable) (?:cable|cord))[.!]?$/i,
  },
  {
    question:
      /^(?:does (?:it|this)(?: (?:headset|device)) (?:support|have) bluetooth|(?:can|does) (?:it|this) (?:connect|pair) (?:via|over|using|with) bluetooth)$/i,
    paraphrase:
      /^(?:(?:can|could) i (?:pair|connect to) (?:it|this|the (?:headset|speaker)) (?:via|over|using|with) bluetooth|does (?:it|this|the (?:headset|speaker|device)) (?:work|connect|pair) (?:via|over|using|with) bluetooth)$/i,
    yes: /^(?:it|the (?:device|headset|speaker)) supports bluetooth(?: [1-9]\d?\.\d)?[.!]?$/i,
    no: /^(?:no bluetooth support|(?:it|the (?:device|headset|speaker)) (?:does not|doesn't) support bluetooth)[.!]?$/i,
  },
];

function descriptionClaims(question, sources, semantic = false) {
  const normalized = compact(question).replace(/[?.!]+$/u, "");
  const claim = claims.find(
    ({ question: pattern, paraphrase }) =>
      pattern.test(normalized) || (semantic && paraphrase?.test(normalized)),
  );
  const description = sources.filter(({ quote }) => quote);
  return {
    yes: claim ? description.filter(({ value }) => claim.yes.test(value)) : [],
    no: claim ? description.filter(({ value }) => claim.no.test(value)) : [],
  };
}

function citation({ label, value, source, quote }) {
  return { label, value, source, quote };
}

function descriptionAnswer({ yes, no }, selected) {
  if (yes.length && no.length)
    return {
      verdict: "Unknown",
      reason: "The seller’s description gives conflicting details.",
      evidence: [citation(yes[0]), citation(no[0])],
    };
  const hit = selected ?? yes[0] ?? no[0];
  if (!hit) return null;
  return {
    verdict: yes.length ? "Yes" : "No",
    reason: "The seller says: “" + hit.quote + "”",
    evidence: [citation(hit)],
  };
}

export function descriptionEvidence(question, sources) {
  return descriptionAnswer(descriptionClaims(question, sources));
}

export async function modelDescriptionEvidence(question, sources, rank) {
  const claims = descriptionClaims(question, sources, true);
  if (claims.yes.length && claims.no.length) return descriptionAnswer(claims);
  const support = claims.yes.length ? claims.yes : claims.no;
  if (!support.length) return null;
  const ids = new Set(support.map(({ id }) => id));
  const choices = [
    ...support,
    ...sources.filter(({ id }) => !ids.has(id)),
  ].slice(0, 8);
  const scores = await rank(question, choices);
  if (
    !Array.isArray(scores) ||
    scores.length !== choices.length ||
    !scores.every(Number.isFinite)
  )
    return null;
  const best = scores.indexOf(Math.max(...scores));
  const selected = choices[best];
  const competing = scores.filter((_, index) => !ids.has(choices[index].id));
  if (
    !ids.has(selected.id) ||
    scores[best] < 0.33 ||
    (competing.length && scores[best] - Math.max(...competing) < 0.12)
  )
    return null;
  return descriptionAnswer(claims, selected);
}

export function hasComparison(question) {
  return /\d\s*w(?:atts?)?\b|\b(?:USB-C|USB-A|HDMI|3\.5 mm)\b/i.test(question);
}

export function requirement(question) {
  if (
    /\b(?:and|or|but|maximum|at most|under|less than|without|not)\b/i.test(
      question,
    )
  )
    return null;
  const powers = [...question.matchAll(/\b([1-9]\d{0,3})\s*w(?:atts?)?\b/gi)];
  const ports = [...question.matchAll(/\b(USB-C|USB-A|HDMI|3\.5 mm)\b/gi)];
  if (powers.length === 1 && !ports.length)
    return {
      field: "watts",
      target: powers[0][1],
      exact: /\b(?:exactly|rated at)\b/i.test(question),
    };
  if (ports.length === 1 && !powers.length)
    return { field: "connector", target: ports[0][1], exact: true };
  return null;
}
