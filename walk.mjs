import { chromium } from "playwright-core";
import { pool } from "./lib/db.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
assert.equal(
  (await pool.query("select current_database() db")).rows[0].db,
  "market_test",
);
const recording = process.argv.includes("--record");
if (!recording)
  throw Error("Use --record with a fresh disposable test database");
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const site = "http://127.0.0.1:3000";
async function open(name) {
  const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => console.log("page error", e.message));
  await p.goto(site);
  await p.getByRole("button", { name: "Account", exact: true }).click();
  await p
    .getByRole("button", {
      name: name === "studio" ? "Sign in as a seller" : "Sign in as a buyer",
      exact: true,
    })
    .click();
  await p.locator("[name=email]").fill(name + "@demo.test");
  await p.locator("[name=password]").fill("counterpoint");
  await p.locator("form button").first().click();
  await p
    .getByRole("heading", {
      name: name === "studio" ? "Seller dashboard" : "Buyer dashboard",
      exact: true,
    })
    .waitFor();
  await p.locator("header .logo").click();
  await p
    .locator(".card")
    .first()
    .waitFor()
    .catch(async (e) => {
      console.log(await p.locator("body").innerText());
      throw e;
    });
  return p;
}
const [a, b, s] = await Promise.all(["maya", "leo", "studio"].map(open));
const start = Date.now();
let right = b,
  frame = 0,
  stop = false,
  caption = "",
  lines = [];
function note(t) {
  caption = t;
  console.log(Math.round((Date.now() - start) / 1000), t);
}
const until = async (seconds) =>
  sleep(recording ? Math.max(0, seconds * 1000 - Date.now() + start) : 300);
async function capture() {
  mkdirSync(".local/frames", { recursive: true });
  while (!stop) {
    const n = frame++,
      r = right;
    lines.push([
      n,
      (Date.now() - start) / 1000,
      caption,
      r === s ? "Studio  /  seller" : "Leo  /  buyer",
    ]);
    await Promise.all(
      [a, r].map((p, i) =>
        p.screenshot({
          path: ".local/frames/" + i + "-" + n + ".jpg",
          quality: 85,
          timeout: 10000,
        }),
      ),
    );
    await sleep(300);
  }
  writeFileSync(".local/frames/timeline.json", JSON.stringify(lines));
}
const movie = recording ? capture() : null;
const click = (p, text) =>
  p.getByRole("button", { name: text, exact: true }).click();
const search = (p, text) => p.getByLabel("Search", { exact: true }).fill(text);
const card = (p, text) =>
  p.locator(".card").filter({ hasText: text }).first().click();
try {
  note(
    "Relay  /  Two signed-in buyers, one live catalogue. Synthetic listings and accounts.",
  );
  await until(3);
  note(
    "The four markers open live listings. Keyboard and text links reach the same items.",
  );
  await a.getByRole("link", { name: "View Loop headphones Max" }).click();
  await a
    .locator(".detail")
    .getByRole("heading", { name: "Loop headphones Max", exact: true })
    .waitFor();
  await until(9);
  await a.locator("header .logo").click();
  await until(11);
  await search(a, "charger");
  await b.getByLabel("Sort").selectOption("Ending soon");
  await until(14);
  await a.getByLabel("Category", { exact: true }).selectOption("Power");
  note(
    "Maya filters by category and keyword. Leo sorts by the server deadline.",
  );
  await until(21);
  await Promise.all([a, b].map((p) => card(p, "Arc charger Air")));
  await until(28);
  note("Lot 1 starts at ₹100 with a ₹5 increment. Watch both bid histories.");
  const bid = async (p, x) => {
    await p.locator("input[type=number]").fill(x);
    await click(p, "Place bid");
  };
  await until(35);
  const t = Date.now();
  await bid(a, "100");
  await b.getByText("₹100 high bid").waitFor({ timeout: 2000 });
  console.log("visible update ms", Date.now() - t);
  await until(46);
  note(
    "₹104 is below the required increment. Rejected bids leave the clock unchanged.",
  );
  await bid(b, "104");
  await b.getByText("Minimum ₹105", { exact: true }).waitFor();
  await until(64);
  note(
    "Leo bids ₹105 in the final two minutes. The server adds 120 seconds to the previous end.",
  );
  await bid(b, "105");
  await a.getByText("₹105 high bid").waitFor({ timeout: 2000 });
  await until(78);
  note(
    "The high bid is visible without reloading. Each buyer sees auction-local bidder numbers.",
  );
  await until(89);
  await click(a, "Ask Relay");
  await a.getByPlaceholder("Ask about this product").fill("45 W");
  note(
    "Buyer check  /  Qwen selects the spec. Code compares the exact power rating against the minimum.",
  );
  await until(97);
  await click(a, "Check compatibility");
  await a.getByText("Compatible", { exact: true }).waitFor({ timeout: 48000 });
  await until(112);
  note("An undocumented Bluetooth requirement should return Unknown.");
  await a.getByPlaceholder("Ask about this product").fill("Bluetooth");
  await click(a, "Check compatibility");
  await a.getByText("Unknown", { exact: true }).waitFor();
  await click(a, "Minimize");
  await until(127);
  right = s;
  await click(s, "Account");
  await click(s, "New listing");
  note(
    "Seller check  /  Studio provides four facts. Local inference has no tools or network lookup.",
  );
  await until(135);
  await s
    .locator("textarea")
    .fill(
      "Title: Orbit charger\nDescription: Compact 65 W adapter\nCategory: Power\nTags: USB-C",
    );
  await until(145);
  await click(s, "Check evidence");
  await s.getByText("L1 · Title: Orbit charger").waitFor({ timeout: 48000 });
  note(
    "Each field must match a full source line. No warranty is inferred. The seller can edit before saving.",
  );
  await until(162);
  await s.getByLabel("title", { exact: true }).fill("Orbit charger · Studio");
  await until(173);
  right = b;
  await a.locator("header .logo").click();
  await a
    .getByLabel("Category", { exact: true })
    .selectOption("All categories");
  await search(a, "");
  note(
    "Checkout  /  A cart does not reserve stock. Each line is rechecked under lock.",
  );
  await until(182);
  await card(a, "Arc charger Go");
  await until(189);
  await a.getByText(/Add to cart/).click();
  await a.locator("header .logo").click();
  await a.getByLabel("Sort").selectOption("Ending soon");
  await until(198);
  await card(a, "Field camera Air");
  note(
    "Hybrid lot  /  Buy Now is available only before the first accepted bid.",
  );
  await until(209);
  await a.getByRole("button", { name: /Buy Now/ }).click();
  await until(215);
  await click(a, "Cart · 2");
  await click(a, "Review checkout");
  await until(225);
  await click(a, "Confirm demo payment");
  await click(a, "View orders");
  await a.getByText("Paid · demo").first().waitFor();
  note(
    "Both purchases commit together. No card, shipment or external service is involved.",
  );
  await until(240);
  await a.locator("header .logo").click();
  await search(a, "Arc charger Air");
  await card(a, "Arc charger Air");
  note(
    "The worker checks the extended deadline under the same listing lock as bids.",
  );
  await until(255);
  note(
    "Server time drives both countdowns. The browser advances the clock with monotonic elapsed time.",
  );
  await until(271);
  note(
    "The ₹105 reserve is met. Settlement will claim the single unit and create a pending win.",
  );
  await b.getByText("sold", { exact: true }).waitFor({ timeout: 50000 });
  note("Closed  /  Both buyers now see Sold. Only the winning buyer can pay.");
  await until(306);
  await Promise.all(
    [a, b].map(async (p) => {
      await click(p, "Account");
      await click(p, "Auction wins");
    }),
  );
  await b.getByText("Pay Now · mock").waitFor();
  await until(317);
  note(
    "Pay Now changes the purchase status. Stock was already claimed at settlement.",
  );
  await click(b, "Pay Now · mock");
  await b.getByText("Paid · demo").waitFor();
  await until(327);
  await Promise.all(
    [a, b].map(async (p) => {
      await click(p, "Account");
      await click(p, "Orders");
    }),
  );
  note(
    "Separate histories  /  AI-assisted implementation. Local demo with synthetic data and simulated payments.",
  );
  await until(340);
  console.log("walk passed");
} finally {
  stop = true;
  await movie;
  await Promise.all(
    [a, b, s].map((p, i) => p.screenshot({ path: ".local/end" + i + ".png" })),
  );
  await browser.close();
  await pool.end();
}
