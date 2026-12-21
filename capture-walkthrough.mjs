import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { writeFileSync, readFileSync } from "node:fs";
import { Client } from "pg";
const url = "http://127.0.0.1:3118";
if (new URL(process.env.DATABASE_URL).port !== "5689")
  throw Error("Capture requires its disposable demo database.");
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  headless: true,
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
  ],
});
const size = { width: 1440, height: 900 };
const tabs = {};
for (const name of ["shop", "maya", "leo", "studio"]) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  tabs[name] = page;
  await page.goto(url);
}
const { shop, maya, leo, studio } = tabs;
const evidenceTab = await shop.context().newPage();
evidenceTab.setDefaultTimeout(6000);
await evidenceTab.goto("about:blank");
const button = (p, n) =>
  p.getByRole("button", { name: n, exact: typeof n === "string" });
const heading = (p, n) =>
  p.getByRole("heading", { name: n, exact: typeof n === "string" }).first();
const src = (p, s) =>
  p.getByRole("textbox", { name: "Quick product search" }).fill(s);
async function login(p, name) {
  await button(p, "Account").click();
  await p
    .getByRole("button", {
      name: name === "studio" ? "Sign in as a seller" : "Sign in as a buyer",
      exact: true,
    })
    .click();
  await p.locator("[name=email]").fill(name + "@demo.test");
  await p.locator("[name=password]").fill("counterpoint");
  await p
    .locator("form button[type=submit]")
    .filter({ hasText: "Sign in" })
    .click();
  await p
    .getByRole("heading", {
      name: name === "studio" ? "Seller dashboard" : "Buyer dashboard",
      exact: true,
    })
    .waitFor();
}
await Promise.all([
  login(maya, "maya"),
  login(leo, "leo"),
  login(studio, "studio"),
]);
async function product(p, title) {
  await src(p, title);
  await p
    .locator(".quick-results")
    .getByRole("button", { name: title, exact: true })
    .click();
  await p.locator(".detail h2").filter({ hasText: title }).waitFor();
}
async function glide(p, y, ms = 1900) {
  await p.evaluate(
    ({ y, ms }) =>
      new Promise((resolve) => {
        const start = performance.now(),
          a = scrollY;
        const b = Math.min(
          Math.max(0, y),
          document.documentElement.scrollHeight - innerHeight,
        );
        function tick(t) {
          const r = Math.min(1, (t - start) / ms);
          const e = r < 0.5 ? 2 * r * r : 1 - 2 * (1 - r) * (1 - r);
          scrollTo(0, a + (b - a) * e);
          if (r < 1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      }),
    { y, ms },
  );
}
async function to(p, selector, pad = 95, ms = 1800) {
  const a = await p
    .locator(selector)
    .first()
    .evaluate((e) => e.getBoundingClientRect().top + scrollY);
  await glide(p, a - pad, ms);
}
const clips = [];
let active = shop;
const frames = new Map();
const sessions = new Map();
for (const page of [...Object.values(tabs), evidenceTab]) {
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    frames.set(page, Buffer.from(data, "base64"));
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 86,
    maxWidth: size.width,
    maxHeight: size.height,
    everyNthFrame: 1,
  });
  sessions.set(page, cdp);
}
await shop.bringToFront();
let captionText = "";
async function tag(p, k, title, sub = "") {
  active = p;
  await p.bringToFront();
  captionText = title;
  clips.push({ s: Math.round((Date.now() - start) / 1000), chapter: k, title });
  console.log(clips.at(-1));
  await p.evaluate(
    ({ k, title, sub }) => {
      let n = document.querySelector("#capture-note");
      if (!n) {
        n = document.createElement("div");
        n.id = "capture-note";
        n.style =
          "position:fixed;z-index:2147483647;bottom:20px;left:22px;max-width:640px;border-radius:11px;padding:12px 16px;background:#09271fea;color:#fff;box-shadow:0 6px 26px #18282335;pointer-events:none;font:500 15px/1.4 system-ui";
        for (let i = 0; i < 3; i++)
          n.appendChild(document.createElement("div"));
        document.body.appendChild(n);
      }
      n.children[0].style =
        "font-weight:750;font-size:12px;letter-spacing:.09em;color:#a7dbbf;text-transform:uppercase;";
      n.children[1].style = "font-weight:700;font-size:18px;margin-top:3px;";
      n.children[2].style = "font-size:13px;color:#d4e5dd;margin-top:2px;";
      n.children[0].textContent = "RELAY / " + k;
      n.children[1].textContent = title;
      n.children[2].textContent = sub;
    },
    { k, title, sub },
  );
  await wait(350);
}
const ff = spawn(
  process.env.FFMPEG,
  [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    "30",
    "-vcodec",
    "mjpeg",
    "-i",
    "pipe:0",
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-maxrate",
    "660k",
    "-bufsize",
    "1500k",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    ".local/Relay_Smooth_Walkthrough.mp4",
  ],
  { stdio: ["pipe", "ignore", "inherit"] },
);
ff.stdin.on("error", () => {});
const done = once(ff, "exit");
let last = null,
  sent = 0,
  dropped = 0,
  first = 0,
  congested = false;
ff.stdin.on("drain", () => (congested = false));
const tick = setInterval(() => {
  if (congested) {
    dropped++;
    return;
  }
  const image = frames.get(active) ?? last;
  if (!image) return;
  if (!first) first = Date.now();
  last = image;
  const expected = Math.floor(((Date.now() - first) * 30) / 1000) + 1;
  for (let i = 0; i < 4 && sent < expected; i++) {
    const ready = ff.stdin.write(image);
    sent++;
    if (!ready) {
      congested = true;
      break;
    }
  }
}, 12);
let start;
const at = async (s) => {
  const offset = s * 1000 - (Date.now() - start);
  if (offset > 0) await wait(offset);
};
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
// Prepare only the fresh disposable recording database; never change a deadline after bidding starts.
const fixture = await db.query(
  "update items set ends=clock_timestamp()+interval '196 seconds',version=version+1 where id=1 and outcome is null and not exists(select 1 from bids where auction_id=1)",
);
if (fixture.rowCount !== 1)
  throw Error("Capture requires a freshly seeded first auction.");

start = Date.now();
let passed = false;
try {
  await tag(
    shop,
    "01 / PUBLIC STOREFRONT",
    "From the hero to the full catalogue",
    "A private local capture with synthetic data and simulated checkout.",
  );
  await at(5);
  await to(shop, ".category-shop", 100, 2350);
  await at(11);
  await to(shop, ".shelf", 145, 1800);
  await at(17);
  await to(shop, "#catalogue", 115, 2200);
  await at(23);
  await shop.getByLabel("Search", { exact: true }).fill("smartphone");
  await shop
    .getByLabel("Category", { exact: true })
    .selectOption("Smartphones");
  await shop.getByLabel("Sort").selectOption({ index: 2 });
  await tag(
    shop,
    "02 / DISCOVERY",
    "Search, category filters, and sort",
    "Search narrows real catalogue records. No account is needed to browse.",
  );
  await at(34);
  await product(shop, "Midnight dual-camera smartphone");
  await tag(
    shop,
    "03 / PRODUCT DETAIL",
    "Product gallery and color variants",
    "Selecting a color opens its own listing and available stock.",
  );
  await at(42);
  await shop
    .locator(".color-variants")
    .getByRole("button", { name: /Silver/ })
    .click();
  await heading(shop, "Silver dual-camera smartphone").waitFor();
  await at(49);
  await button(shop, "Show alternate angle").click();
  await at(56);
  await to(shop, ".detail", 80, 1500);
  await at(63);
  await Promise.all([
    product(maya, "Arc charger Air"),
    product(leo, "Arc charger Air"),
  ]);
  await tag(
    maya,
    "04 / LIVE BIDDING · MAYA",
    "Buyer A opens the auction",
    "This local demo fixture starts near closing time; settlement runs on the server.",
  );
  const bid = async (p, x) => {
    await p.locator(".detail input[type=number]").fill(x);
    await button(p, "Place bid").click();
  };
  await wait(3600);
  const t = Date.now();
  await bid(maya, "105");
  await leo.getByText("₹105 high bid").waitFor({ timeout: 3500 });
  const latency = Date.now() - t;
  await at(78);
  await tag(
    leo,
    "04 / LIVE BIDDING · LEO",
    "Buyer B sees the new high bid without a refresh",
    "This capture: " +
      latency +
      " ms from sending Buyer A’s bid to observing the update.",
  );
  await at(85);
  await bid(leo, "109");
  await leo.getByText("Minimum ₹110", { exact: true }).waitFor();
  await at(94);
  await bid(leo, "110");
  await maya.getByText("₹110 high bid").waitFor({ timeout: 3500 });
  const accepted = await db.query(
    "select extract(epoch from ends-clock_timestamp())::int seconds from items where id=1",
  );
  if (accepted.rows[0].seconds < 190 || accepted.rows[0].seconds > 230)
    throw Error("The demo did not observe exactly one late extension.");
  await tag(
    maya,
    "04 / LIVE BIDDING · MAYA",
    "The bid updates in both sessions",
    "Below-minimum bids are rejected. The late accepted bid adds two minutes.",
  );
  await at(105);
  await button(maya, "Ask Relay").click();
  const chat = maya.getByRole("dialog", { name: "Ask Relay" });
  await chat
    .getByRole("textbox", { name: "Product question" })
    .fill("Does this supply 45 W?");
  await button(maya, "Check compatibility").click();
  await chat
    .getByText("Compatible", { exact: true })
    .waitFor({ timeout: 55000 });
  await tag(
    maya,
    "05 / CHECK LISTED SPECS",
    "A compatibility answer grounded in the listing",
    "The app compares the requested wattage to the listed value without inventing a spec.",
  );
  await wait(5300);
  await button(maya, "Minimize").click();
  await product(maya, "Loop headphones Max");
  await button(maya, "Ask Relay").click();
  await chat
    .getByRole("textbox", { name: "Product question" })
    .fill("Can I remove the cord?");
  await button(maya, "Check compatibility").click();
  await chat
    .locator(".ask-answer")
    .getByText(/detachable cable/i)
    .first()
    .waitFor({ timeout: 55000 });
  await tag(
    maya,
    "05 / BUYER AI",
    "Ask a natural question about a listing",
    "The model locates the seller’s statement about the detachable cable. Its response cites that exact text.",
  );
  await wait(6200);
  await button(maya, "Minimize").click();
  await shop.goto(new URL("/sell", url).href);
  await heading(shop, "Sell on Relay").waitFor();
  await tag(
    shop,
    "06 / SELL ON RELAY",
    "A separate entry point for the seller workspace",
    "Buyers can browse; only a seller account can publish listings.",
  );
  await wait(5250);
  await button(studio, "New listing").click();
  await tag(
    studio,
    "06 / SELLER WORKSPACE",
    "Seller tools are separate from buyer accounts",
    "Set listing type, pricing, stock and auction terms from the seller editor.",
  );
  await to(studio, "textarea", 130, 1300);
  await studio
    .locator("textarea")
    .filter({ visible: true })
    .first()
    .fill("compact desk charger\n65 W output\nUSB-C port\nmatte black finish");
  await button(studio, "Draft listing").click();
  await studio
    .getByRole("heading", { name: "Review the suggested listing" })
    .waitFor({ timeout: 55000 });
  await tag(
    studio,
    "06 / SELLER AI",
    "Rough product notes become an editable listing",
    "The model orders the supplied facts and picks a title, category and tags. Each displayed sentence comes from a cited source note.",
  );
  await wait(8500);
  await button(studio, "Use editable suggestion").click();
  await studio.getByText(/I reviewed the final fields/).waitFor();
  await to(studio, ".fields", 100, 1250);
  const review = studio.getByRole("checkbox", {
    name: /I reviewed the final fields/,
  });
  await studio
    .getByRole("textbox", { name: "title", exact: true })
    .fill("Relay Demo USB-C desk charger");
  await studio
    .getByRole("textbox", { name: "Specs (JSON)", exact: true })
    .fill('{"connector":"USB-C","watts":65}');
  await review.check();
  await wait(4800);
  await button(studio, "Save private draft").click();
  await studio.getByText("Private draft saved", { exact: true }).waitFor();
  await to(studio, ".seller-stock", 110, 1200);
  await studio
    .getByRole("button", { name: /Edit Relay Demo USB-C desk charger/ })
    .waitFor();
  await tag(
    studio,
    "06 / SELLER INVENTORY",
    "The reviewed listing appears in the seller’s inventory",
    "Only an authenticated seller can edit their own listings.",
  );
  await wait(5600);
  await tag(
    maya,
    "07 / CART",
    "Review a fixed-price purchase",
    "Choose a product and open the slide-in cart.",
  );
  await product(maya, "Midnight dual-camera smartphone");
  await maya
    .locator(".color-variants")
    .getByRole("button", { name: /Silver/ })
    .click();
  await maya.getByRole("button", { name: /Add to cart/ }).click();
  await product(maya, "Field camera Air");
  const buy = maya.getByRole("button", { name: /Buy Now/ });
  if ((await buy.count()) && (await buy.first().isEnabled())) {
    await buy.first().click();
    await tag(
      maya,
      "07 / CART",
      "Fixed price and hybrid Buy Now",
      "The hybrid item is purchasable before its first bid.",
    );
  }
  await wait(2800);
  await button(maya, /^Cart · /).click();
  await wait(5700);
  await button(maya, "Review checkout").click();
  await tag(
    maya,
    "08 / DEMO CHECKOUT",
    "Review the order before confirming",
    "No card details, payment provider, or real charge.",
  );
  await wait(6000);
  await button(maya, "Confirm demo payment").click();
  await heading(maya, "Demo order confirmed").waitFor();
  await wait(4000);
  await button(maya, "View orders").click();
  await maya.locator(".order-product").first().waitFor();
  await tag(
    maya,
    "08 / PURCHASE HISTORY",
    "My Orders shows what was purchased",
    "Product name, thumbnail, color and payment status stay attached to the order.",
  );
  await wait(6500);
  await shop.goto(url);
  await shop
    .getByRole("banner")
    .getByRole("button", { name: "Deals", exact: true })
    .click();
  await tag(
    shop,
    "10 / DEALS",
    "Browse the current deals",
    "Shoppers can jump from the shared header straight to a filtered catalogue.",
  );
  await wait(5200);
  await shop
    .getByRole("banner")
    .getByRole("button", { name: "Relay", exact: true })
    .click();
  await tag(
    shop,
    "10 / SHOPPING EXPERIENCE",
    "Deals, support, and the store footer",
    "The public deployment can be browsed without a site password.",
  );
  await to(shop, "footer", 90, 2900);
  await wait(5500);
  if (process.env.CAPTURE_MODEL_PID) {
    process.kill(Number(process.env.CAPTURE_MODEL_PID), "SIGTERM");
    await wait(1200);
    await product(maya, "Loop headphones Max");
    await button(maya, "Ask Relay").click();
    await chat
      .getByRole("textbox", { name: "Product question" })
      .fill("Is the cord removable?");
    await button(maya, "Check compatibility").click();
    await chat
      .getByText(/Local model unavailable/i)
      .waitFor({ timeout: 12000 });
    await tag(
      maya,
      "11 / MODEL OFF",
      "Commerce stays available when the model is off",
      "The product still shows its specs. Only the optional AI answer is unavailable.",
    );
    await wait(6500);
  }
  await shop.goto(url);
  await product(shop, "Canvas utility overshirt");
  await tag(
    shop,
    "11 / PRODUCT ART",
    "Cloth, canvas and powder-coated steel",
    "Original synthetic renders show the specific demo item and its alternate angle.",
  );
  await wait(4500);
  await button(shop, "Show alternate angle").click();
  await wait(5100);
  await product(shop, "Clay canvas low-tops");
  await wait(3400);
  await shop
    .locator(".color-variants")
    .getByRole("button", { name: /Navy/ })
    .click();
  await heading(shop, "Navy canvas low-tops").waitFor();
  await button(shop, "Show alternate angle").click();
  await wait(4800);
  await product(shop, "Forest task lamp");
  await wait(4600);
  await at(296);
  await tag(
    leo,
    "09 / AUCTION RESULT",
    "The backend closes the auction",
    "Only the server can settle the auction after its extended deadline.",
  );
  await leo
    .locator(".quote time")
    .filter({ hasText: /^sold$/i })
    .waitFor({ timeout: 175000 });
  await wait(5500);
  await button(leo, "Account").click();
  await button(leo, "My Bids").click();
  await button(leo, "Wins").click();
  await tag(
    leo,
    "09 / MY BIDS → WINS",
    "Track all bids; pay a winning order separately",
    "Stock was already claimed by server settlement. This step only marks the demo order paid.",
  );
  await wait(5600);
  await button(leo, /Pay Now/).click();
  await leo
    .getByText(/Paid · demo/i)
    .first()
    .waitFor();
  await wait(6500);
  await at(345);
  const raw = process.env.CAPTURE_VERIFY_LOG
    ? readFileSync(process.env.CAPTURE_VERIFY_LOG, "utf8")
    : "";
  const verified = raw
    .split(/\r?\n/)
    .filter((x) =>
      /^(Race lot |Deadline extension|Winning stock|PASS (equal race|post-lock|mixed rollback|12 SSE|bid receipt|seller inventory))/.test(
        x,
      ),
    );
  if (verified.length >= 7) {
    await evidenceTab.evaluate((lines) => {
      document.body.style =
        "margin:0;padding:100px 100px;background:#eff3ee;color:#152c22;font:18px/1.6 system-ui";
      const h = document.createElement("h1");
      h.textContent = "Relay / Automated verification";
      document.body.appendChild(h);
      const sub = document.createElement("p");
      sub.textContent =
        "Actual output: npm run verify · fresh local PostgreSQL · application API";
      document.body.appendChild(sub);
      const pre = document.createElement("pre");
      pre.style =
        "font:18px/1.65 ui-monospace,monospace;background:#162a22;color:#d8efe0;padding:30px;border-radius:14px";
      pre.textContent = lines.join("\n");
      document.body.appendChild(pre);
    }, verified);
    await tag(
      evidenceTab,
      "12 / VERIFICATION",
      "Two lock waiters, one accepted bid, one stored row",
      "Source and setup: github.com/dhruvkandpal78/marketplace-take-home",
    );
  } else {
    await tag(
      shop,
      "12 / SOURCE AND SETUP",
      "Run the automated checks from the README",
      "Source and setup: github.com/dhruvkandpal78/marketplace-take-home",
    );
  }
  await wait(11500);
  passed = true;
} catch (e) {
  console.error("CAPTURE FAILED", captionText, e.stack);
  try {
    await active.screenshot({ path: ".local/capture-failed.png" });
  } catch {}
} finally {
  clearInterval(tick);
  ff.stdin.end();
  const [code] = await done;
  writeFileSync(
    ".local/capture-chapters.json",
    JSON.stringify({ passed, ffmpeg: code, sent, dropped, clips }, null, 2),
  );
  console.log({ passed, code, sent, dropped });
  await db.end();
  await browser.close();
  if (!passed || code !== 0) process.exitCode = 1;
}
