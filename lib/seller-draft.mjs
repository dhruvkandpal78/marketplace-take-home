// The model proposes prose; this guard checks citations, factual vocabulary and claims.
const risky =
  /\b(?:warrant(?:y|ies|ed)|guarantee(?:d|s)?|certified|medical-grade|waterproof|genuine|authentic|best|free shipping|lifetime)\b/iu;
const negative =
  /\b(?:not|never|no|without|lacks?|cannot|doesn['’]t|isn['’]t|unconfirmed|unspecified)\b/iu;
const allowedGlue = new Set(
  "a an and are as at by comes for from has have in includes including is it its of on the this to with features featuring offers designed available also paired giving you your option listing product item each provides".split(
    " ",
  ),
);
const normalize = (s) =>
  String(s).normalize("NFKC").trim().replace(/\s+/gu, " ");
const words = (s) =>
  normalize(s)
    .toLowerCase()
    .replace(/(\d)\s+(w|kw|gb|tb|mah|mm|cm|kg|hz|v)\b/gu, "$1$2")
    .match(/[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*/gu) || [];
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
        /[₹$€£]/u.test(fact)
      )
        return [];
      return [{ line: index + 1, fact, quote: line.trim() }];
    })
    .slice(0, 8);
}
function verifyText(text, source) {
  if (
    !text ||
    risky.test(text) ||
    negative.test(text) ||
    /[₹$€£]|https?:|@/iu.test(text)
  )
    throw Error("Unsupported seller claim");
  const sourceWords = new Set(words(source));
  if (
    words(text).some((word) => !sourceWords.has(word) && !allowedGlue.has(word))
  )
    throw Error("Draft introduced unsupported wording");
  const sourceRatings = new Set(ratings(source));
  if (ratings(text).some((rating) => !sourceRatings.has(rating)))
    throw Error("Draft introduced unsupported specifications");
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
function supportedSentence(text, source) {
  try {
    verifyText(text, source);
    return text;
  } catch (error) {
    // A single optional marketing tail is discarded, never shown as a fact.
    const prefix = text.split(
      /,\s+(?:providing|making|offering|ensuring)\b/i,
    )[0];
    if (prefix === text || prefix.length < 12) throw error;
    verifyText(prefix, source);
    return prefix;
  }
}
export function verifySellerDraft(raw, sources) {
  if (sources.length < 2)
    throw Error("Provide at least two factual product notes");
  const all = sources.map((s) => s.fact).join(" ");
  const listByLine = new Map(sources.map((s) => [s.line, s]));
  const distinctWattage = new Set(
    ratings(all).filter((x) => /^(?:\d+(?:\.\d+)?)(?:w|kw)$/i.test(x)),
  );
  if (distinctWattage.size > 1)
    throw Error("Confirm the listing wattage before drafting");
  const title = normalize(raw.title);
  verifyText(title, all);
  const tags = [...new Set(raw.tags.map(normalize))];
  for (const tag of tags) verifyText(tag, all);
  const refs = new Map();
  const description = raw.sentences
    .map(({ text, lines }) => {
      const matched = [...new Set(lines)].map((n) => listByLine.get(n));
      if (!matched.length || matched.some((x) => !x))
        throw Error("Invalid source reference");
      const phrase = normalize(text);
      const grounded = supportedSentence(
        phrase,
        matched.map((s) => s.fact).join(" "),
      );
      for (const x of matched)
        refs.set(x.line, { key: "description", line: x.line, quote: x.quote });
      return /[.!?]$/u.test(grounded) ? grounded : grounded + ".";
    })
    .join(" ");
  if (description.length > 900)
    throw Error("Reduce listing description length");
  return {
    values: {
      title,
      description,
      category: raw.category,
      tags: tags.join(", "),
    },
    refs: [...refs.values()],
  };
}
