import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import {
  buyerSources,
  descriptionEvidence,
  modelDescriptionEvidence,
} from "./lib/buyer-grounding.mjs";
import { rankBuyerSources } from "./lib/buyer-model.mjs";

const base = "http://127.0.0.1:3000";
const offline = process.env.RELAY_TEST_MODEL_OFFLINE === "yes";
const model = offline ? undefined : "all-MiniLM-L6-v2";
async function post(action, body, cookie) {
  const start = performance.now();
  const response = await fetch(base + "/api/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    status: response.status,
    ms: Math.round(performance.now() - start),
  };
}
const login = await post("login", {
  email: "maya@demo.test",
  password: "counterpoint",
  role: "buyer",
});
assert.equal(login.status, 200);
const snapshot = await (await fetch(base + "/api/snapshot")).json();
const product = (title) => snapshot.rows.find((row) => row.title === title);
const headset = product("Loop headphones Max");
const charger = product("Arc charger Air");
function ask(question, listing = headset) {
  return post(
    "check",
    { id: listing.id, version: listing.version, question },
    login.cookie,
  );
}

const cold = await ask("Does the cord come off?");
assert.equal(cold.status, 200);
assert.equal(cold.data.model, model);
assert.equal(cold.data.verdict, offline ? "Unknown" : "Yes");
const samples = [];
for (let i = 0; i < 10; i++) {
  const warm = await ask("Can I remove the cord?");
  assert.equal(warm.status, 200);
  assert.equal(warm.data.model, model);
  assert.equal(warm.data.verdict, "Yes");
  assert.equal(
    warm.data.evidence[0].quote,
    "The headset comes with a detachable cable.",
  );
  samples.push(warm.ms);
}
samples.sort((a, b) => a - b);
console.log("Ask Relay HTTP milliseconds", {
  offline,
  cold: cold.ms,
  warmMedian: (samples[4] + samples[5]) / 2,
  warmMax: samples.at(-1),
});
for (const question of [
  "Is it waterproof?",
  "Is the cable USB?",
  "Can I remove the cord and use Bluetooth?",
]) {
  const result = await ask(question);
  assert.equal(result.data.verdict, "Unknown");
  assert.equal(result.data.model, undefined);
}
for (const [question, verdict] of [
  ["Can it supply 45 W?", "Compatible"],
  ["Can it supply 90 W?", "Incompatible"],
]) {
  const result = await ask(question, charger);
  assert.equal(result.data.verdict, verdict);
  assert.equal(result.data.model, undefined);
}
const burst = await Promise.all(
  Array.from({ length: 12 }, () => ask("Can I remove the cord?")),
);
assert.ok(
  burst.every(({ status, data }) => status === 200 && data.verdict === "Yes"),
);
assert.ok(
  burst.some(({ data }) => !data.model),
  "Busy inference must fall back to evidence",
);
console.log("Ask Relay 12 concurrent checks", {
  model: burst.filter(({ data }) => data.model).length,
  maxMs: Math.max(...burst.map(({ ms }) => ms)),
});

// Replay the exact persisted public fixture without writing to any database.
const wiredQuote = "Padded wired over-ear set · Edition 7";
const publicHeadset = {
  description: wiredQuote,
  specs: { connector: "3.5 mm" },
};
const publicSources = buyerSources(publicHeadset);
const wiredQuestions = [
  "Is this a wired headset?",
  "Is it a wired headset?",
  "Are these wired headphones?",
  "Are these headphones wired?",
  "Is this a wired over-ear headset?",
];
for (const question of wiredQuestions) {
  const result = await modelDescriptionEvidence(
    question,
    publicSources,
    rankBuyerSources,
  );
  assert.equal(result?.verdict, offline ? undefined : "Yes", question);
  if (!offline) assert.equal(result.evidence[0].quote, wiredQuote);
  assert.equal(
    descriptionEvidence(question, publicSources).evidence[0].quote,
    wiredQuote,
  );
}
for (const question of [
  "Can I remove the cord?",
  "Does it support Bluetooth?",
  "Is this a wired headset and can I remove the cord?",
]) {
  assert.equal(descriptionEvidence(question, publicSources), null);
  assert.equal(
    await modelDescriptionEvidence(question, publicSources, rankBuyerSources),
    null,
  );
}
const contradictorySources = buyerSources({
  ...publicHeadset,
  description: wiredQuote + "\nThe headset is not wired.",
});
const conflicting = await modelDescriptionEvidence(
  wiredQuestions[0],
  contradictorySources,
  () => {
    assert.fail("Conflicting evidence must bypass model ranking");
  },
);
assert.equal(conflicting.verdict, "Unknown");
assert.equal(conflicting.evidence.length, 2);
console.log(
  "PASS exact public headset evidence, wired paraphrases, unsupported and contradictory claims",
);

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [1440, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
    });
    await page.goto(base);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Account").click();
    await button("Sign in as a buyer").click();
    await page.locator("[name=email]").fill("maya@demo.test");
    await page.locator("[name=password]").fill("counterpoint");
    await page
      .locator("form button[type=submit]")
      .filter({ hasText: "Sign in" })
      .click();
    await page.getByRole("heading", { name: "Buyer dashboard" }).waitFor();
    await page
      .getByRole("textbox", { name: "Quick product search" })
      .fill("Loop headphones Max");
    await page
      .locator(".quick-results")
      .getByRole("button", { name: "Loop headphones Max", exact: true })
      .click();
    await page
      .locator(".detail h2")
      .filter({ hasText: "Loop headphones Max" })
      .waitFor();
    await button("Ask Relay").click();
    const panel = page.getByRole("dialog", { name: "Ask Relay" });
    const askInBrowser = async (question) => {
      await panel
        .getByRole("textbox", { name: "Product question" })
        .fill(question);
      await button("Check compatibility").click();
      await panel.getByText(question, { exact: true }).waitFor();
    };
    await askInBrowser(
      offline ? "Can I remove the cord?" : "Does the cord come off?",
    );
    if (model) await panel.getByText(model, { exact: true }).waitFor();
    await panel.getByText("Listing details", { exact: true }).click();
    await panel.getByText(/detachable cable.*Seller description/).waitFor();
    await askInBrowser("Is it waterproof?");
    await panel.getByText("Unknown", { exact: true }).waitFor();
    assert.equal(
      await panel.getByText("all-MiniLM-L6-v2", { exact: true }).count(),
      0,
    );
    await page.close();
    console.log("PASS Ask Relay evidence and unknown at", width, "px");
  }
} finally {
  await browser.close();
}

if (!offline && process.env.RELAY_TEST_WEB_PID) {
  const processes = execFileSync(
    "ps",
    ["-o", "pid=,args=", "--ppid", process.env.RELAY_TEST_WEB_PID],
    { encoding: "utf8" },
  );
  const processLine = processes
    .split("\n")
    .find((line) => line.includes("buyer-model-worker.mjs"));
  const child = Number(processLine?.trim().split(/\s+/)[0]);
  assert.ok(Number.isSafeInteger(child) && child > 0);
  process.kill(child, "SIGSTOP");
  try {
    const slow = await ask("Can I remove the cord?");
    assert.equal(slow.status, 200);
    assert.equal(slow.data.verdict, "Yes");
    assert.equal(slow.data.model, undefined);
    const recovery = await ask("Can it supply 45 W?", charger);
    assert.equal(recovery.data.verdict, "Compatible");
    console.log(
      "PASS stopped model child falls back and the web process stays healthy",
      slow.ms,
      "ms",
    );
  } finally {
    try {
      process.kill(child, "SIGCONT");
    } catch (failure) {
      if (failure.code !== "ESRCH") throw failure;
    }
  }
}
