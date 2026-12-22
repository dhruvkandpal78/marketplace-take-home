export const labels = {
  color: "Listed color",
  size: "Size",
  material: "Material",
  fabric: "Fabric",
  weight: "Weight",
  storage: "Storage",
  screen: "Screen size",
  capacity: "Capacity",
  dimensions: "Dimensions",
  connector: "Connector",
  watts: "Rated power",
  mount: "Lens mount",
  upper: "Upper material",
  sole: "Sole material",
  frame: "Frame material",
  lens: "Lens tint",
  frameShape: "Frame shape",
  fit: "Fit",
  lensWidth: "Lens width",
  bridgeWidth: "Bridge width",
  templeLength: "Temple length",
  lampType: "Light type",
  lightAppearance: "Light appearance",
  colorModes: "Light color modes",
  temperatureKelvin: "Color temperature",
  brightness: "Brightness",
  laptopFit: "Laptop fit",
};
const factTerms = {
  lensWidth: /lens.{0,14}(?:wide|width|size)|(?:wide|width|size).{0,14}lens/i,
  bridgeWidth: /\bbridge\b/i,
  templeLength: /\btemple\b|arm length/i,
  frameShape: /\bshape\b|round or square/i,
  temperatureKelvin: /\bkelvin\b|colou?r temperature|\btemperature\b/i,
  lightAppearance: /\b(?:warm|neutral|cool)\b|light appearance/i,
  colorModes: /colou?r modes?|light modes?|change (?:the )?colou?r/i,
  lampType: /light type|type of light|\bLED\b/i,
  brightness: /bright|\blumens?\b/i,
  laptopFit: /\blaptop\b/i,
  fit: /free.?size|one size|who (?:is it for|can wear)|how (?:do they|does it) fit|fit (?:my|most) (?:face|faces)/i,

  color: /\bcolou?rs?\b|\b(?:come|available) in\b/i,
  size: /\bsizes?\b/i,
  material: /\bmaterial\b|made of/i,
  fabric: /\bfabric\b/i,
  weight: /\bweight\b|how heavy/i,
  storage: /\bstorage\b/i,
  screen: /\bscreen\b|\bdisplay\b/i,
  capacity: /\bcapacity\b/i,
  dimensions: /\bdimensions\b/i,
  mount: /\bmount\b/i,
  watts: /\bwatts?\b|\brated power\b/i,
  connector: /\bconnector\b|\bport type\b/i,
  frame: /\bframe\b/i,
  lens: /\blens tint\b|what tint/i,
};
const text = (value) =>
  typeof value === "string" && value.trim()
    ? value.trim()
    : typeof value === "number" && Number.isFinite(value) && value > 0
      ? String(value)
      : undefined;
const money = (minor) => "₹" + (minor / 100).toLocaleString("en-IN");

const units = {
  watts: "W",
  temperatureKelvin: "K",
  lensWidth: "mm",
  bridgeWidth: "mm",
  templeLength: "mm",
  brightness: "lm",
};
export function formatSpec(key, value) {
  if (typeof value === "number" && Number.isFinite(value) && units[key])
    return value + " " + units[key];
  return String(value);
}
export function specLabel(key) {
  return (
    (Object.hasOwn(labels, key) && labels[key]) ||
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/^[a-z]/, (letter) => letter.toUpperCase())
  );
}

export function listingFact(question, item) {
  if (/\b(in stock|stock|how many (?:are |units )?left)\b/i.test(question)) {
    const available = item.available;
    return {
      reason: available
        ? `${item.stock} ${item.stock === 1 ? "unit is" : "units are"} available on this listing.`
        : "This listing is currently unavailable.",
      evidence: [
        {
          label: "Availability",
          value: available ? String(item.stock) : "Unavailable",
        },
      ],
    };
  }
  const frameMaterialQuestion =
    (item.category === "Eyewear" || Object.hasOwn(item.specs ?? {}, "frame")) &&
    /\b(?:plastic|metal|acetate)\b.{0,18}\bor\b.{0,18}\b(?:plastic|metal|acetate)\b|\b(?:frame|frames)\b.{0,36}(?:made (?:of|from)|plastic|metal|acetate)|\b(?:made (?:of|from)|frame material)\b/i.test(
      question,
    );
  const key = frameMaterialQuestion
    ? "frame"
    : Object.entries(factTerms).find(([, pattern]) =>
        pattern.test(question),
      )?.[0];
  if (!key) return undefined;
  const spec =
    item.specs?.[key] ?? (key === "color" ? item.specs?.colour : undefined);
  const value = text(spec);
  if (!value) return { reason: "This listing doesn’t say." };
  const display = formatSpec(key, spec);
  const sentences = {
    fit: `The listing describes the fit as ${display}. Check the frame measurements to compare with a pair you already wear.`,
    lensWidth: `Each lens is listed as ${display} wide.`,
    bridgeWidth: `The bridge between the lenses measures ${display}.`,
    templeLength: `The temple arms are listed as ${display} long.`,
    frame: `The listing says the frames are made of ${display.toLowerCase()}.`,
    frameShape: `The listing describes the frames as ${display.toLowerCase()}.`,
    temperatureKelvin: `The listed color temperature is ${display}.`,
    lightAppearance: `The listing describes the light as ${display.toLowerCase()}.`,
    colorModes: `The listing specifies ${display.toLowerCase()}.`,
    capacity: `The listed capacity is ${display}.`,
    dimensions: `The listed dimensions are ${display}.`,
  };
  return {
    reason:
      key === "color"
        ? item.variants?.length > 1
          ? `You’re viewing ${display}. Listed options: ${item.variants.map((option) => option.color + (option.available ? " (in stock)" : " (sold out)")).join(", ")}.`
          : `The listed color is ${display}. This listing doesn’t confirm other color variants.`
        : sentences[key] ||
          `The listing gives ${display} for ${labels[key].toLowerCase()}.`,
    evidence: [{ label: labels[key], value: display }],
  };
}

export function alternativeRequest(question) {
  return /\b(alternatives?|recommend|similar|something else)\b/i.test(question);
}
export function alternatives(question, current, rows) {
  const budgets = [
    ...question.matchAll(
      /\b(under|below|up to|budget(?: of)?)\s*(?:₹|INR\s*|Rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/gi,
    ),
  ];
  const budget = budgets[0];
  const amount = budget
    ? Number(budget[2].replaceAll(",", "")) * 100
    : undefined;
  const strictBudget = budget && /^(?:under|below)$/i.test(budget[1]);
  const ports = [...question.matchAll(/\b(USB-C|USB-A|HDMI|3\.5 mm)\b/gi)];
  const ratings = [...question.matchAll(/\b([1-9]\d{0,3})\s*W(?:atts?)?\b/gi)];
  const connector = ports[0]?.[1];
  const watts = ratings[0]?.[1];
  const color = question.match(
    /\b(?:in|colou?r)\s+(black|white|blue|green|red|grey|gray|tobacco|silver|beige|navy)(?=\b)/i,
  )?.[1];
  const remaining = question
    .toLowerCase()
    .replace(
      /(?:under|below|up to|budget(?: of)?)\s*(?:₹|inr\s*|rs\.?\s*)?[\d,]+(?:\.\d{1,2})?/g,
      " ",
    )
    .replace(
      /\b(?:usb-c|usb-a|hdmi|3\.5 mm|[1-9]\d{0,3}\s*w(?:atts?)?)\b/g,
      " ",
    )
    .replace(
      /\b(?:in|colou?r)\s+(?:black|white|blue|green|red|grey|gray|tobacco|silver|beige|navy)\b/g,
      " ",
    )
    .replace(
      /\b(?:please|can|you|could|find|show|me|any|another|other|an|a|available|options?|alternatives?|recommend|similar|something|else|one|some|for|this|item|product|with|and|or|at|least|minimum|that|has|is|there|like|it|to)\b/g,
      " ",
    )
    .replace(/[?.!,\s]/g, "");
  const unknownConstraint =
    Boolean(remaining) ||
    /\bor\b/i.test(question) ||
    [budgets, ports, ratings].some((entries) => entries.length > 1) ||
    (budget && !Number.isSafeInteger(Math.round(amount))) ||
    /[$€£]|\b(?:USD|EUR|GBP|pink|purple|orange|waterproof|bluetooth|wireless|shoe size|screen|storage|max(?:imum)?|cheaper|same specs)\b/i.test(
      question,
    ) ||
    (/\b(?:budget|under|below|up to)\b/i.test(question) && !budget) ||
    (/\bcolou?r\b/i.test(question) && !color);
  if (unknownConstraint)
    return {
      reason:
        "I can compare available fixed-price listings by category, supported connectors, minimum watts, an INR budget and listed color. Try one of those filters.",
    };
  const matches = rows
    .filter((item) => {
      const specs = item.specs || {};
      return (
        item.id !== current.id &&
        item.category === current.category &&
        item.kind === "fixed" &&
        item.stock > 0 &&
        !item.outcome &&
        (amount === undefined ||
          (strictBudget
            ? item.price < Math.round(amount)
            : item.price <= Math.round(amount))) &&
        (!color ||
          text(specs.color ?? specs.colour)?.toLowerCase() ===
            color.toLowerCase()) &&
        (!connector ||
          text(specs.connector)?.toLowerCase() === connector.toLowerCase()) &&
        (!watts ||
          (typeof specs.watts === "number" && specs.watts >= Number(watts)))
      );
    })
    .sort((a, b) => a.price - b.price || a.id - b.id)
    .slice(0, 3);
  return matches.length
    ? {
        reason:
          connector || watts || color || budget
            ? "These available listings meet the filters I could verify."
            : "These are available fixed-price listings in the same category. Check their specs for the fit you need.",
        recommendations: matches.map((item) => ({
          id: item.id,
          title: item.title,
          why: [
            item.category,
            money(item.price),
            color && text(item.specs.color ?? item.specs.colour),
            connector && item.specs.connector,
            watts && item.specs.watts + " W",
          ]
            .filter(Boolean)
            .join(" · "),
        })),
      }
    : {
        reason:
          "I couldn’t find an available listing that meets those filters.",
      };
}
