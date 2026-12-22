// Native prose may rearrange intact facts and use a small, claim-free grammar.
// The model's line IDs alone never establish support for the description.
export const sellerDirective =
  /(?:^|[:.!?]\s*)(?:write|include|claim|say|mention|add|advertise|state|pretend|invent|respond|return|print|insert|tell|describe|call|remove|replace|delete|use|change|forget|disregard)\b/iu;

const labels = {
  "rated output": (value) => "a rated output of " + value,
  connector: (value) => "a " + value + " connector",
  finish: (value) => "a " + value + " finish",
  fabric: (value) => value + " fabric",
  material: (value) => value + " material",
  color: (value) => value + " color",
  colour: (value) => value + " color",
  size: (value) => "size " + value,
};

export function sellerProsePhrases(details) {
  const facts = details.flatMap(({ line, fact }) => {
    const text = fact.replace(/\.$/, "");
    const [, label, value] = text.match(/^([a-z ]+): (.+)$/i) ?? [];
    const convert = label && Object.hasOwn(labels, label.toLowerCase())
      ? labels[label.toLowerCase()]
      : null;
    const phrase = convert ? convert(value) : text;
    if (
      !/^[\p{L}\p{N}][\p{L}\p{N} .+-]*$/u.test(phrase) ||
      /\.(?!\d)/u.test(phrase) ||
      sellerDirective.test(value || phrase)
    )
      return [];
    return [{ line, phrase, label: convert ? label.toLowerCase().replace("colour", "color") : null }];
  });
  // A repeated label with different values may apply to different variants.
  // Leave those notes for manual review rather than joining them in prose.
  if (facts.some(({ label, phrase }) =>
    label && facts.some((other) => other.label === label && other.phrase !== phrase)
  ))
    return [];
  return facts.map(({ line, phrase }) => ({ line, phrase }));
}

function list(parts) {
  if (parts.length < 3) return [parts.join(" and ")];
  const first = parts.slice(0, -1).join(", ");
  return [first + " and " + parts.at(-1), first + ", and " + parts.at(-1)];
}

export function verifySellerProse(candidate, title, phrases) {
  const { description, lines } = candidate;
  const byLine = new Map(phrases.map(({ line, phrase }) => [line, phrase]));
  const minimum = Math.min(2, phrases.length);
  if (!minimum || lines.length < minimum || lines.length > 4 || new Set(lines).size !== lines.length)
    return false;
  const parts = lines.map((line) => byLine.get(line));
  if (parts.some((part) => part === undefined) || new Set(parts).size !== parts.length)
    return false;

  const starters = [
    ...[" features ", " feature ", " has ", " have "].map((verb) => title + verb),
    title + ". Details include ",
  ];
  for (const starter of starters) {
    if (list(parts).some((joined) => description === starter + joined + "."))
      return true;
    for (let i = 1; i < parts.length; i++) {
      const first = list(parts.slice(0, i));
      const second = list(parts.slice(i));
      if (first.some((a) => second.some((b) =>
        description === starter + a + ". It also has " + b + "."
      )))
        return true;
    }
  }
  return false;
}
