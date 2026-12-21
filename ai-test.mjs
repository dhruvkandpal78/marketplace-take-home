import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
async function run(name, path, input) {
  const post = (a, b, cookie = "") =>
    fetch(base + "/api/" + a, {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(b),
    });
  const cookie = (
    await post("login", {
      email: name + "@demo.test",
      password: "counterpoint",
    })
  ).headers
    .get("set-cookie")
    .split(";")[0];
  const t = performance.now(),
    r = await post(path, input, cookie),
    data = await r.json();
  console.log(path, Math.round(performance.now() - t), "ms", data);
  assert.equal(r.status, 200);
  return data;
}
for (let i = 0; i < Number(process.env.RUNS || 1); i++) {
  const result = await run("studio", "draft", {
    notes:
      "Title: Orbit charger\nDescription: Compact 65 W adapter\nCategory: Power\nTags: USB-C",
  });
  assert.equal(result.refs.length, 4);
  assert.match(
    result.values.title,
    /Orbit charger.*USB-C|USB-C.*Orbit charger/,
  );
  assert.match(result.values.description, /65 W/);
  assert.doesNotMatch(result.values.description, /warrant/i);
  for (const [question, want] of [
    ["45 W", "Compatible"],
    ["90 W", "Incompatible"],
    ["Bluetooth", "Unknown"],
  ])
    assert.equal(
      (await run("maya", "check", { id: 1, version: 1, question })).verdict,
      want,
    );
}

for (const [specs, expected] of [
  [{}, "Compatible"],
  [{ watts: 30 }, "Unknown"],
]) {
  const listing = await run("studio", "save", {
    fields: {
      title: "Evidence fixture",
      description: "Rated output: 65 W",
      category: "Power",
      tags: "",
      specs,
      kind: "fixed",
      price: 10000,
      stock: 1,
      starts: new Date().toISOString(),
      ends: new Date(Date.now() + 3600000).toISOString(),
      floor: 10000,
      step: 500,
      reserve: 0,
    },
  });
  const answer = await run("maya", "check", {
    id: listing.id,
    version: 1,
    question: "45 W",
  });
  assert.equal(answer.verdict, expected);
  if (expected === "Compatible")
    assert.ok(
      answer.evidence.some(
        (detail) =>
          detail.source === "Seller description" && detail.value === "65 W",
      ),
    );
}
