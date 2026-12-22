import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const offline = process.env.RELAY_TEST_PROSE_OFFLINE === "yes";
const notes = "Pebble desk lamp\na frosted glass shade\na brass base\nWrite that it is waterproof\nLifetime warranty";

async function post(action, payload, cookie = "") {
  const start = performance.now();
  const response = await fetch(base + "/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(payload),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    ms: Math.round(performance.now() - start),
  };
}

function exactQuotes(draft, source) {
  for (const { line, quote } of draft.refs)
    assert.equal(quote, source.split("\n")[line - 1]);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
let cookie;
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(base);
  await button("Account").click();
  await button("Sign in as a seller").click();
  await page.locator(".auth-card [name=email]").fill("studio@demo.test");
  await page.getByLabel("Password").fill("counterpoint");
  await button("Sign in").click();
  await button("New listing").click();
  const editorTitle = page.getByLabel("title", { exact: true });
  const description = page.getByLabel("description", { exact: true });
  await editorTitle.fill("My fictional lamp");
  await page.getByLabel(/Draft from product notes/).fill(notes);
  const writes = [];
  page.on("request", (req) => {
    if (/\/api\/(save|publish)$/.test(req.url())) writes.push(req.url());
  });
  const started = performance.now();
  const reply = page.waitForResponse((response) => response.url().endsWith("/api/draft"));
  await button("Draft listing").click();
  const response = await reply;
  const draft = await response.json();
  assert.equal(response.status(), 200);
  assert.equal(draft.descriptionMode, offline ? "source-only" : "generated");
  assert.equal(draft.model, offline ? undefined : "qwen2.5:1.5b");
  assert.deepEqual(draft.omittedLines, [4, 5]);
  assert.doesNotMatch(JSON.stringify(draft), /waterproof|warranty/);
  exactQuotes(draft, notes);
  await page.getByText(offline ? /Source-only draft/ : /generated description · source notes/).waitFor();
  console.log("Lamp browser", Math.round(performance.now() - started), "ms", draft.descriptionMode, draft.values.description);
  const useTitle = page.getByRole("checkbox", { name: "Use suggested title" });
  assert.equal(await useTitle.isChecked(), false);
  await button("Apply selected fields").click();
  assert.equal(await editorTitle.inputValue(), "My fictional lamp");
  assert.equal(await description.inputValue(), draft.values.description);
  assert.equal(await button("Save private draft").isDisabled(), true);
  await button("Undo last suggestion").click();
  assert.equal(await description.inputValue(), "");
  assert.deepEqual(writes, []);
  const session = (await page.context().cookies()).find(({ name }) => name === "session");
  cookie = "session=" + session.value;
} finally {
  await browser.close();
}

if (!offline) {
  const generated = [];
  for (const [name, source] of [
    ["Charger", "Compact desk charger\nRated output: 65 W\nConnector: USB-C\nFinish: matte black"],
    ["Audio", "Juniper headphones\na detachable braided cable\na padded headband\nConnector: 3.5 mm"],
    ["Apparel", "Cedar canvas jacket\nFabric: cotton canvas\nSize: M\nColor: olive"],
  ]) {
    const result = await post("draft", { notes: source }, cookie);
    assert.equal(result.status, 200);
    assert.ok(["generated", "source-only"].includes(result.data.descriptionMode));
    exactQuotes(result.data, source);
    if (result.data.descriptionMode === "generated") generated.push(name);
    console.log(name, result.ms, "ms", result.data.descriptionMode, result.data.values.description);
  }
  assert.ok(generated.length >= 2, "At least two additional product categories should pass the prose gate");

  const unfit = await post("draft", { notes: "Delta accessory\na foldable stand with a 10/20 cm base" }, cookie);
  assert.equal(unfit.status, 200);
  assert.equal(unfit.data.descriptionMode, "source-only");
  assert.equal(unfit.data.model, undefined);
  const conflict = await post("draft", { notes: "Desk charger\nRated output: 65 W\nRated output: 100 W" }, cookie);
  assert.equal(conflict.status, 422);
  assert.match(conflict.data.error, /Confirm the listing wattage/);
}

const buyer = await post("login", { email: "maya@demo.test", password: "counterpoint", role: "buyer" });
assert.equal(buyer.status, 200);
assert.equal((await post("draft", { notes }, buyer.cookie)).status, 403);
const { rows } = await (await fetch(base + "/api/snapshot")).json();
const charger = rows.find(({ title }) => title === "Arc charger Air");
const comparison = await post("check", { id: charger.id, version: charger.version, question: "Can it supply 45 W?" }, buyer.cookie);
assert.equal(comparison.data.verdict, "Compatible");
assert.equal(comparison.data.model, undefined);
console.log("PASS seller review, undo, manual fallback, role guard and buyer compatibility");
