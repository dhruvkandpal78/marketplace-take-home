import assert from "node:assert/strict";

const base = process.env.TEST_URL || "http://127.0.0.1:3000";
async function post(path, input, cookie = "") {
  const start = performance.now();
  const res = await fetch(base + "/api/" + path, {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  console.log(
    path,
    res.status,
    Math.round(performance.now() - start) + " ms",
    JSON.stringify(data),
  );
  return { res, data };
}
async function authenticate(name) {
  const { res } = await post("login", {
    email: name + "@demo.test",
    role: name === "studio" ? "seller" : "buyer",
    password: "counterpoint",
  });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie").split(";")[0];
}
const buyer = await authenticate("maya"),
  seller = await authenticate("studio");
async function response(role, path, input, expected = 200) {
  const { res, data } = await post(path, input, role);
  assert.equal(res.status, expected);
  return data;
}
const notes =
  "compact desk charger\n65 W output\nUSB-C port\nmatte black finish";
const draft = await response(seller, "draft", { notes });
assert.equal(draft.values.category, "Power");
assert.match(draft.values.title, /charger/i);
assert.match(draft.values.description, /65\s*W/i);
assert.match(draft.values.description, /USB-C/i);
assert.doesNotMatch(draft.values.description, /warranty|guarantee/i);
assert.ok(
  draft.refs.every((row) => notes.split("\n")[row.line - 1] === row.quote),
);
assert.ok(draft.refs.length >= 2);
for (const [question, want] of [
  ["Will it supply enough power for a 45 W device?", "Compatible"],
  ["I need at least 90 watts. Would this work?", "Incompatible"],
  ["Does this support Bluetooth?", "Unknown"],
]) {
  const answer = await response(buyer, "check", {
    id: 1,
    version: 1,
    question,
  });
  assert.equal(answer.verdict, want);
  assert.equal(
    answer.model,
    undefined,
    "Typed comparison must not claim model inference",
  );
}
const baseFields = {
  title: "Evidence fixture",
  category: "Audio",
  tags: "",
  specs: { connector: "3.5 mm" },
  kind: "fixed",
  price: 10000,
  stock: 1,
  starts: new Date().toISOString(),
  ends: new Date(Date.now() + 3600000).toISOString(),
  floor: 10000,
  step: 500,
  reserve: 0,
};
const related = await response(seller, "save", {
  fields: {
    ...baseFields,
    description:
      "The headset comes with a detachable cable. The case is fabric.",
  },
});
await response(seller, "publish", { id: related.id, version: 1 });
const fact = await response(buyer, "check", {
  id: related.id,
  version: 2,
  question: "Can I remove the cord?",
});
assert.ok(fact.model, "The natural-language case must use a real model");
assert.ok(
  fact.evidence.some(
    (x) =>
      x.source === "Seller description" && x.quote.includes("detachable cable"),
  ),
);
const unsupported = await response(buyer, "check", {
  id: related.id,
  version: 2,
  question: "Can I use this under water?",
});
assert.equal(unsupported.verdict, "Unknown");
for (const [specs, expected] of [
  [{}, "Compatible"],
  [{ watts: 30 }, "Unknown"],
]) {
  const listing = await response(seller, "save", {
    fields: {
      ...baseFields,
      category: "Power",
      description: "Rated output: 65 W",
      specs,
    },
  });
  await response(seller, "publish", { id: listing.id, version: 1 });
  const answer = await response(buyer, "check", {
    id: listing.id,
    version: 2,
    question: "Does this supply 45 W?",
  });
  assert.equal(answer.verdict, expected);
  if (expected === "Compatible")
    assert.ok(
      answer.evidence.some(
        (x) => x.source === "Seller description" && x.value === "65 W",
      ),
    );
}
console.log(
  "PASS local rough-note seller draft, natural buyer questions, strict specs, contradictions and missing facts",
);
