import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { renameSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { buyerModel } from "./lib/buyer-model.mjs";

const base = "http://127.0.0.1:3000";
const password = "fictional-seller-test";
const notes = [
  "Compact USB-C desk charger",
  "Matte black finish",
  "USB-C port",
  "65 W output",
  "Rated output: 0.065 kW",
  "Input: 90 W",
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
    retryAfter: response.headers.get("retry-after"),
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

const snapshot = await (await fetch(base + "/api/snapshot")).json();
const headset = snapshot.rows.find(({ title }) => title === "Loop headphones Max");
const ask = () => post("check", {
  id: headset.id,
  version: headset.version,
  question: "Can I remove the cord?",
}, buyer.cookie);
const coldNotes = "Compact USB-C desk charger\nUSB-C port\n65 W output";
const coldDraft = post("draft", { notes: coldNotes }, other.cookie);
const web = Number(process.env.RELAY_TEST_WEB_PID);
assert.ok(web > 0);
let modelPid;
const start = performance.now();
while (!modelPid && performance.now() - start < 3000) {
  const children = spawnSync(
    "ps", ["-o", "pid=,args=", "--ppid", web.toString()], {
      encoding: "utf8",
      // ps exits 1 when the web process has not forked the worker yet.
    },
  ).stdout;
  const worker = children.split("\n").find((line) => line.includes("buyer-model-worker.mjs"));
  modelPid = Number(worker?.trim().split(/\s+/)[0]);
  if (!modelPid) await delay(10);
}
assert.ok(modelPid, "The seller request must start the shared worker");
process.kill(modelPid, "SIGSTOP");
try {
  const busy = await ask();
  assert.equal(busy.data.verdict, "Yes");
  assert.equal(busy.data.model, undefined);
  const burstDraft = await post("draft", { notes: coldNotes }, other.cookie);
  assert.equal(burstDraft.status, 429);
  assert.ok(Number(burstDraft.retryAfter) > 0 && Number(burstDraft.retryAfter) <= 5);
  assert.equal(burstDraft.data.model, undefined);
  await delay(4200);
} finally {
  process.kill(modelPid, "SIGCONT");
}
const cold = await coldDraft;
assert.equal(cold.status, 200);
assert.equal(cold.data.model, buyerModel);
assert.deepEqual(cold.data.refs.map(({ quote }) => quote).sort(), coldNotes.split("\n").sort());
console.log("PASS exact three-line fixture after delayed cold start");

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("title", { exact: true });
  const description = page.getByLabel("description", { exact: true });
  const editorNotes = page.getByLabel(/Draft from product notes/);
  const writes = [];
  let browserDraftRequests = 0;
  page.on("request", (req) => {
    if (/\/api\/(save|publish)$/.test(req.url())) writes.push(req.url());
    if (req.url().endsWith("/api/draft")) browserDraftRequests++;
  });

  await page.goto(base);
  await button("Account").click();
  await button("Sign in as a seller").click();
  await button("Create a seller account").click();
  await page.locator(".auth-card [name=email]").fill("draft-fixture@demo.test");
  await page.getByLabel("Password").fill(password);
  await button("Create account").click();
  await button("New listing").click();
  const manualTitle = "My fictional charger";
  const manualDescription = "My description";
  const tooFew = "Compact USB-C desk charger\nLifetime warranty";
  await title.fill(manualTitle);
  await description.fill(manualDescription);
  const category = page.getByRole("combobox", { name: /^category/ });
  await category.selectOption("Home");
  const stock = page.getByLabel("stock", { exact: true });
  await stock.fill("2");
  await editorNotes.fill(tooFew);
  const rejection = page.waitForResponse((res) => res.url().endsWith("/api/draft"));
  await button("Draft listing").click();
  const invalid = await rejection;
  assert.equal(invalid.status(), 422);
  const invalidBody = await invalid.json();
  assert.equal(invalidBody.model, undefined);
  await page.getByText(/Enter an item name and at least one factual detail/).waitFor();
  assert.equal(await editorNotes.inputValue(), tooFew);
  assert.equal(await title.inputValue(), manualTitle);
  assert.equal(await description.inputValue(), manualDescription);

  const shortName = "AC\nUSB-C port";
  await editorNotes.fill(shortName);
  const nameRejection = page.waitForResponse((res) => res.url().endsWith("/api/draft"));
  await button("Draft listing").click();
  assert.equal((await nameRejection).status(), 422);
  await page.getByText(/Enter an item name of 4–100 characters/).waitFor();
  assert.equal(await editorNotes.inputValue(), shortName);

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
  assert.equal(suggestion.refs.length, 6);
  assert.deepEqual(suggestion.omittedLines, [7]);
  assert.doesNotMatch(JSON.stringify(suggestion), /Lifetime warranty/);
  await page.getByText(/Lines omitted from this suggestion: 7/).waitFor();
  assert.equal(suggestion.verdict, undefined);
  assert.ok(suggestion.refs.some(({ quote }) => quote === "Rated output: 0.065 kW"));
  assert.ok(suggestion.refs.some(({ quote }) => quote === "Input: 90 W"));
  for (const { line, quote } of suggestion.refs)
    assert.equal(quote, notes.split("\n")[line - 1]);
  await page.getByText(/all-MiniLM-L6-v2 · source notes/).waitFor();
  assert.equal(await editorNotes.inputValue(), notes);
  assert.equal(await title.inputValue(), manualTitle);
  assert.equal(await description.inputValue(), manualDescription);
  const useTitle = page.getByRole("checkbox", { name: "Use suggested title" });
  const useDescription = page.getByRole("checkbox", { name: "Use suggested description" });
  const useCategory = page.getByRole("checkbox", { name: "Use suggested category" });
  const useTags = page.getByRole("checkbox", { name: "Use suggested tags" });
  assert.equal(await useTitle.isChecked(), false);
  assert.equal(await useDescription.isChecked(), false);
  assert.equal(await useCategory.isChecked(), false);
  assert.equal(await useTags.isChecked(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const beforeApply = browserDraftRequests;
  await button("Draft listing").focus();
  await page.keyboard.press("Tab");
  assert.equal(await useTitle.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Tab");
  assert.equal(await useDescription.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Space");
  assert.equal(await useDescription.isChecked(), true);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await useTags.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  const apply = button("Apply selected fields");
  assert.equal(await apply.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  assert.equal(await title.inputValue(), manualTitle);
  assert.equal(await description.inputValue(), suggestion.values.description);
  assert.equal(await category.inputValue(), "Home");
  assert.equal(await page.getByLabel("tags", { exact: true }).inputValue(), "");
  assert.equal(await stock.inputValue(), "2");
  assert.equal(browserDraftRequests, beforeApply);
  await button("Undo last suggestion").click();
  assert.equal(await description.inputValue(), manualDescription);
  assert.equal(await button("Undo last suggestion").count(), 0);
  assert.equal(await button("Save private draft").isDisabled(), false);

  // Reapply chosen fields and then edit an applied field before undoing.
  await useTitle.check();
  await useDescription.check();
  await useTags.uncheck();
  await apply.click();
  assert.equal(await title.inputValue(), suggestion.values.title);
  await title.fill("Edited fictional charger");
  await title.fill(suggestion.values.title);
  await stock.fill("3");
  await button("Undo last suggestion").click();
  assert.equal(await title.inputValue(), suggestion.values.title);
  assert.equal(await description.inputValue(), manualDescription);
  assert.equal(await stock.inputValue(), "3");
  assert.equal(await category.inputValue(), "Home");
  assert.equal(await button("Undo last suggestion").count(), 0);
  assert.equal(browserDraftRequests, beforeApply);
  await title.fill("Edited fictional charger");
  assert.equal(await button("Save private draft").isDisabled(), true);
  assert.deepEqual(writes, []);
  console.log("PASS mobile field selection and one-step undo preserving later manual edits");

  const session = (await page.context().cookies()).find(({ name }) => name === "session");
  const seller = "session=" + session.value;
  const repeated = page.waitForResponse((res) => res.url().endsWith("/api/draft"));
  await button("Draft listing").click();
  const throttled = await repeated;
  assert.equal(throttled.status(), 429);
  const retrySeconds = Number(throttled.headers()["retry-after"]);
  assert.ok(retrySeconds > 0 && retrySeconds <= 5);
  const retryBody = await throttled.json();
  assert.equal(retryBody.model, undefined);
  await page.getByText(retryBody.error, { exact: true }).waitFor();
  assert.equal(await editorNotes.inputValue(), notes);
  assert.equal(await title.inputValue(), "Edited fictional charger");
  assert.equal(await title.isEditable(), true);
  await delay(retrySeconds * 1000);
  const unclassified = await post("draft", {
    notes: "Delta Edition\nMatte black finish",
    category: "",
  }, seller);
  assert.equal(unclassified.status, 200);
  assert.equal(unclassified.data.values.category, undefined);
  assert.deepEqual(unclassified.data.omittedLines, []);
  assert.equal(unclassified.data.model, buyerModel);
  console.log("PASS seller-only Retry-After, manual editing, and reset");
  const burst = await Promise.all([
    post("draft", { notes }, other.cookie),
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

  // Let the seller's last admitted request expire before testing absent assets.
  await delay(5000);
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
    assert.match(body.error, /temporarily unavailable.*editing manually/);
    assert.equal(await button("Apply selected fields").count(), 0);
    assert.equal(await editorNotes.inputValue(), notes);
    assert.equal(await title.inputValue(), "Edited fictional charger");
    assert.equal(await description.inputValue(), manualDescription);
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
