import assert from "node:assert/strict";
import { renameSync } from "node:fs";
import { chromium } from "playwright-core";
import { buyerModel } from "./lib/buyer-model.mjs";

const base = "http://127.0.0.1:3000";
const password = "fictional-seller-test";
const notes = [
  "Compact USB-C desk charger",
  "Matte black finish",
  "USB-C port",
  "65 W output",
  "Lifetime warranty",
].join("\n");

async function post(action, data, cookie = "") {
  const response = await fetch(base + "/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(data),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

const other = await post("signup", {
  email: "other-draft@demo.test",
  password,
  role: "seller",
});
const buyer = await post("login", {
  email: "maya@demo.test",
  password: "counterpoint",
  role: "buyer",
});
assert.equal(other.status, 200);
assert.equal(buyer.status, 200);
assert.equal((await post("draft", { notes })).status, 401);
assert.equal((await post("draft", { notes }, buyer.cookie)).status, 403);

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("title", { exact: true });
  const editorNotes = page.getByLabel(/Draft from product notes/);
  const writes = [];
  page.on("request", (req) => {
    if (/\/api\/(save|publish)$/.test(req.url())) writes.push(req.url());
  });

  await page.goto(base);
  await button("Account").click();
  await button("Sign in as a seller").click();
  await button("Create a seller account").click();
  await page.locator(".auth-card [name=email]").fill("draft-fixture@demo.test");
  await page.getByLabel("Password").fill(password);
  await button("Create account").click();
  await button("New listing").click();
  await editorNotes.fill(notes);
  const draft = page.waitForResponse((res) => res.url().endsWith("/api/draft"));
  await button("Draft listing").click();
  const response = await draft;
  assert.equal(response.status(), 200);
  const suggestion = await response.json();
  assert.equal(suggestion.model, buyerModel);
  assert.equal(suggestion.values.category, "Power");
  assert.equal(suggestion.values.title, "Compact USB-C desk charger");
  assert.match(suggestion.values.description, /USB-C port.*Matte black finish/);
  assert.match(suggestion.values.description, /65 W output/);
  assert.doesNotMatch(suggestion.values.description, /warranty/i);
  assert.equal(suggestion.refs.length, 4);
  for (const { line, quote } of suggestion.refs)
    assert.equal(quote, notes.split("\n")[line - 1]);
  await page.getByText(/all-MiniLM-L6-v2 · source notes/).waitFor();
  assert.equal(await title.inputValue(), "");
  await button("Use editable suggestion").click();
  assert.equal(await title.inputValue(), suggestion.values.title);
  await title.fill("Edited fictional charger");
  assert.equal(await button("Save private draft").isDisabled(), true);
  assert.deepEqual(writes, []);
  console.log("PASS real MiniLM ranking, exact evidence, editable seller review");

  const snapshot = await (await fetch(base + "/api/snapshot")).json();
  const headset = snapshot.rows.find(({ title }) => title === "Loop headphones Max");
  const ask = () => post("check", {
    id: headset.id,
    version: headset.version,
    question: "Can I remove the cord?",
  }, buyer.cookie);
  const session = (await page.context().cookies()).find(({ name }) => name === "session");
  const seller = "session=" + session.value;
  const burst = await Promise.all([
    post("draft", { notes }, seller),
    ...Array.from({ length: 8 }, ask),
  ]);
  assert.ok([200, 503].includes(burst[0].status));
  if (burst[0].status === 503) assert.equal(burst[0].data.model, undefined);
  assert.ok(burst.slice(1).every(({ status, data }) =>
    status === 200 && data.verdict === "Yes" &&
    data.evidence[0].quote === "The headset comes with a detachable cable."
  ));
  assert.ok(burst.slice(1).some(({ data }) => !data.model));
  assert.equal((await ask()).data.model, buyerModel);
  console.log("PASS concurrent buyer evidence and subsequent MiniLM inference");

  const weights = ".local/buyer-model/model.onnx";
  renameSync(weights, weights + ".offline");
  try {
    const manual = page.waitForResponse((res) => res.url().endsWith("/api/draft"));
    await button("Draft listing").click();
    const unavailable = await manual;
    assert.equal(unavailable.status(), 503);
    const body = await unavailable.json();
    assert.equal(body.model, undefined);
    await page.getByText(body.error, { exact: true }).waitFor();
    assert.equal(await button("Use editable suggestion").count(), 0);
    assert.equal(await title.inputValue(), "Edited fictional charger");
    await title.fill("Manual fictional charger");
    await page.getByLabel("I reviewed the final fields and verified the product claims.").check();
    await button("Save private draft").click();
    await page.getByRole("region", { name: "Your listings" })
      .getByText("Manual fictional charger", { exact: true }).waitFor();
  } finally {
    renameSync(weights + ".offline", weights);
  }
  assert.equal(writes.length, 1);
  assert.match(writes[0], /\/api\/save$/);
  const inventory = await post("seller-inventory", {}, seller);
  const privateDraft = inventory.data.listings.find(
    ({ title }) => title === "Manual fictional charger",
  );
  assert.equal(privateDraft.status, "Private draft");
  assert.equal((await post("edit", { id: privateDraft.id }, other.cookie)).status, 404);
  assert.equal((await post("seller-inventory", {}, other.cookie)).data.listings.length, 0);
  const publicRows = (await (await fetch(base + "/api/snapshot")).json()).rows;
  assert.ok(publicRows.every(({ id }) => id !== privateDraft.id));
  console.log("PASS absent-model manual save, seller ownership, private draft visibility");
} finally {
  await browser.close();
}
