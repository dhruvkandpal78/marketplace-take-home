// The model curates notes; only verified seller text is rendered into the draft.
export class SellerNotesError extends Error {}
const risky =
  /\b(?:warrant(?:y|ies|ed)|guarantee(?:d|s)?|certified|medical-grade|waterproof|genuine|authentic|best|free shipping|lifetime)\b/iu;
const negative =
  /\b(?:not|never|no|without|lacks?|cannot|doesn['’]t|isn['’]t|unconfirmed|unspecified)\b/iu;
const normalize = (s) =>
  String(s).normalize("NFKC").trim().replace(/\s+/gu, " ");
const watts = /(?<![\w.,])([+-]?(?:\d[\d,.]*|\.\d+))\s*(kW|W|kilowatts?|watts?)\b/gi;
const labeledWatts =
  /^(?:(?:rated )?(input|output)(?: power)?\s*:\s*[\d.]+\s*(?:kW|W|kilowatts?|watts?)|[\d.]+\s*(?:kW|W|kilowatts?|watts?) (?:rated )?(input|output)(?: power)?)\.?$/i;

function wattsValue(amount, unit) {
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(amount)) return null;
  let [whole, fraction = ""] = amount.split(".");
  if (unit.toLowerCase().startsWith("k")) {
    fraction = fraction.padEnd(3, "0");
    whole += fraction.slice(0, 3);
    fraction = fraction.slice(3);
  }
  return (whole.replace(/^0+/, "") || "0") + "." + fraction.replace(/0+$/, "");
}

function validateSellerWattage(sources) {
  const ratings = sources.flatMap(({ fact }) => {
    const label = fact.match(labeledWatts);
    return Array.from(fact.matchAll(watts), ([, amount, unit]) => {
      const value = wattsValue(amount, unit);
      return {
        value: value ?? `${amount} ${unit.toLowerCase()}`,
        role: value !== null ? (label?.[1] || label?.[2])?.toLowerCase() : null,
      };
    });
  });
  if (new Set(ratings.map(({ value }) => value)).size <= 1) return;

  const inputs = ratings.filter(({ role }) => role === "input");
  const outputs = ratings.filter(({ role }) => role === "output");
  if (
    inputs.length + outputs.length !== ratings.length ||
    new Set(inputs.map(({ value }) => value)).size > 1 ||
    new Set(outputs.map(({ value }) => value)).size > 1
  )
    throw new SellerNotesError(
      "Confirm the listing wattage. Put each rating on its own line and label it Input or Output.",
    );
}
export function sellerSource(notes) {
  return String(notes)
    .split(/\r?\n/u)
    .flatMap((line, index) => {
      const content = normalize(
        line.replace(/^\s*(?:-(?![\d.])|[•*]|\d+(?:\.(?!\d)|\)))\s*/u, ""),
      );
      if (/^(?:category|tags)\s*:/iu.test(content)) return [];
      const fact = content.replace(/^(?:title|description)\s*:\s*/iu, "");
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
export function sellerItemName(fact) {
  const name = fact.trim().replace(/[.:;]+$/, "");
  if (name.length < 4 || name.length > 100 || !/[\p{L}\p{N}]/u.test(name))
    throw new SellerNotesError(
      "Enter an item name of 4–100 characters on the first usable line.",
    );
  return name;
}

export function omittedSellerLines(notes, refs) {
  const included = new Set(refs.map(({ line }) => line));
  return notes.split(/\r?\n/u).flatMap((text, index) =>
    text.trim() && !included.has(index + 1) ? [index + 1] : [],
  );
}

export function verifySellerDraft(plan, sources) {
  const byLine = new Map(sources.map((row) => [row.line, row]));
  const ids = [plan.titleLine, ...plan.details, ...plan.tags];
  if (ids.some((id) => !byLine.has(id)))
    throw Error("Invalid source reference");
  validateSellerWattage(sources);
  const name = sellerItemName(byLine.get(plan.titleLine).fact);
  const detailIds = [...new Set(plan.details)].filter(
    (id) => id !== plan.titleLine,
  );
  if (!detailIds.length)
    throw Error("Choose at least one separate product detail");
  const descriptionIds = [plan.titleLine, ...detailIds];
  const description = descriptionIds
    .map((id) => sentence(byLine.get(id).fact))
    .join(" ");
  const tags = new Map();
  for (const id of plan.tags) {
    const tag = byLine.get(id).fact.replace(/[.:;]+$/, "");
    if (tag.length && tag.length <= 35 && !tags.has(tag)) tags.set(tag, id);
  }
  return {
    values: {
      title: name[0].toLocaleUpperCase("en-IN") + name.slice(1),
      description,
      ...(plan.category ? { category: plan.category } : {}),
      tags: [...tags.keys()].join(", "),
    },
    refs: [...new Set([...descriptionIds, ...tags.values()])].map(
      (line) => ({
        key: descriptionIds.includes(line) ? "description" : "tags",
        line,
        quote: byLine.get(line).quote,
      }),
    ),
  };
}
