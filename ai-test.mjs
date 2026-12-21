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
  assert.equal(
    (
      await run("studio", "draft", {
        notes:
          "Title: Orbit charger\nDescription: Compact 65 W adapter\nCategory: Power\nTags: USB-C",
      })
    ).refs.length,
    4,
  );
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
