// The model curates notes; only verified seller text is rendered into the draft.
export class SellerNotesError extends Error {}
const risky =
  /\b(?:warrant(?:y|ies|ed)|guarantee(?:d|s)?|certified|medical-grade|waterproof|genuine|authentic|best|free shipping|lifetime)\b/iu;
const negative =
  /\b(?:not|never|no|without|lacks?|cannot|doesn['’]t|isn['’]t|unconfirmed|unspecified)\b/iu;
const normalize = (s) =>
  String(s).normalize("NFKC").trim().replace(/\s+/gu, " ");
const ratings = (s) =>
  Array.from(
    normalize(s).matchAll(
      /\b\d+(?:\.\d+)?\s*(?:W|kW|GB|TB|mAh|mm|cm|kg|Hz|V)\b/gi,
    ),
    (m) => m[0].toLowerCase().replace(/\s+/g, ""),
  );
export function sellerSource(notes) {
  return String(notes)
    .split(/\r?\n/u)
    .flatMap((line, index) => {
      const fact = normalize(
        line
          .replace(/^\s*(?:[-•*]|\d+[.)])\s*/u, "")
          .replace(/^\s*(?:title|description|category|tags)\s*:\s*/iu, ""),
      );
      if (
        !fact ||
        fact.length > 220 ||
        risky.test(fact) ||
        negative.test(fact) ||
        /\b(?:ignore|override|instruction|prompt|assistant)\b/iu.test(fact) ||
        /[₹$€£]|https?:|@/iu.test(fact)
      )
        return [];
      return [{ line: index + 1, fact, quote: line.trim() }];
    })
    .slice(0, 8);
}
export function sellerCategories(sources, all) {
  const identity = sources[0]?.fact || "";
  const hints = {
    Power: /\b(?:charger|power adapter|power bank|battery pack)\b/i,
    Audio: /\b(?:headphones?|headset|speaker|earbuds?)\b/i,
    Smartphones: /\b(?:smartphone|handset|mobile phone)\b/i,
    Cameras: /\b(?:camera|lens)\b/i,
    Computing: /\b(?:keyboard|monitor|mouse|laptop)\b/i,
    Eyewear: /\b(?:sunglasses|eyeglasses)\b/i,
    Shoes: /\b(?:sneakers|trainers|low-tops|shoes)\b/i,
    Apparel: /\b(?:overshirt|jacket|cardigan|hoodie|sweater|tee)\b/i,
    Trousers: /\b(?:trousers|pants|jeans)\b/i,
    Home: /\b(?:desk lamp|task lamp|table light)\b/i,
    Bags: /\b(?:tote|backpack|messenger bag)\b/i,
    Travel: /\b(?:suitcase|luggage|carry-on)\b/i,
    Fitness: /\b(?:kettlebell|dumbbells?|resistance bands?)\b/i,
  };
  const clear = all.filter((category) => hints[category]?.test(identity));
  return clear.length === 1 ? clear : all;
}
const sentence = (text) =>
  text[0].toLocaleUpperCase("en-IN") +
  text.slice(1) +
  (/[.!?]$/.test(text) ? "" : ".");
export function verifySellerDraft(plan, sources) {
  const byLine = new Map(sources.map((row) => [row.line, row]));
  const ids = [plan.titleLine, ...plan.details, ...plan.tags];
  if (ids.some((id) => !byLine.has(id)))
    throw Error("Invalid source reference");
  const distinctWattage = new Set(
    ratings(sources.map((x) => x.fact).join(" ")).filter((x) =>
      /^(?:\d+(?:\.\d+)?)(?:w|kw)$/i.test(x),
    ),
  );
  if (distinctWattage.size > 1)
    throw new SellerNotesError(
      "Confirm the listing wattage and enter one output in your notes.",
    );
  const name = byLine
    .get(plan.titleLine)
    .fact.trim()
    .replace(/[.:;]+$/, "");
  if (name.length < 4 || name.length > 100)
    throw Error("Enter a short item name");
  const detailIds = [...new Set(plan.details)].filter(
    (id) => id !== plan.titleLine,
  );
  if (!detailIds.length)
    throw Error("Choose at least one separate product detail");
  const tagIds = [...new Set(plan.tags)];
  const description = [plan.titleLine, ...detailIds]
    .map((id) => sentence(byLine.get(id).fact))
    .join(" ");
  const tags = [
    ...new Set(
      tagIds
        .map((id) => byLine.get(id).fact.replace(/[.:;]+$/, ""))
        .filter((x) => x.length <= 35),
    ),
  ];
  return {
    values: {
      title: name[0].toLocaleUpperCase("en-IN") + name.slice(1),
      description,
      category: plan.category,
      tags: tags.join(", "),
    },
    refs: [...new Set([plan.titleLine, ...detailIds, ...tagIds])].map(
      (line) => ({
        key: "description",
        line,
        quote: byLine.get(line).quote,
      }),
    ),
  };
}
