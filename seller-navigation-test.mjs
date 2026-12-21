import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const password = "fictional-test-pass";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const button = (p, name) => p.getByRole("button", { name, exact: true });
const heading = (p, name) => p.getByRole("heading", { name, exact: true });
async function auth(p, email, pass = password, submit = "Sign in") {
  await p.locator(".auth-card [name=email]").fill(email);
  await p.getByLabel("Password").fill(pass);
  await button(p, submit).click();
}
async function checkLayout(p, primary, secondary) {
  const a = await button(p, primary).boundingBox();
  const b = await button(p, secondary).boundingBox();
  assert.deepEqual([a.x, a.width, a.height], [b.x, b.width, b.height]);
  assert.ok(a.height >= 44);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
}
async function post(route, data = {}, cookie = "") {
  const response = await fetch(base + "/api/" + route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
      cookie,
    },
    body: JSON.stringify(data),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}
const account = (role) => ({
  email: `other-${role}@demo.test`,
  password,
  role,
});

try {
  for (const width of [1440, 320, 390]) {
    const p = await browser.newPage({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
    });
    await p.goto(base);
    await p.waitForFunction(async () => (await fetch("/api/snapshot")).ok);
    const header = p.locator("header");
    assert.equal(
      await header.getByRole("button", { name: "Market", exact: true }).count(),
      0,
    );
    assert.equal(await header.getByText("Sell on Relay").count(), 0);
    for (const role of ["buyer", "seller"]) {
      const email = `${role}-${width}@demo.test`;
      await button(p, "Account").click();
      await button(p, `Sign in as a ${role}`).click();
      await heading(p, `Sign in as a ${role}`).waitFor();
      await checkLayout(p, "Sign in", `Create a ${role} account`);
      await button(p, `Create a ${role} account`).click();
      await p
        .getByText("Use a fictional address such as name@demo.test.")
        .waitFor();
      await checkLayout(p, "Create account", "Back to sign in");
      await auth(p, "test@demo.com", password, "Create account");
      await p
        .getByRole("alert")
        .getByText(/Use an address ending in @demo.test/)
        .waitFor();
      await auth(p, email, password, "Create account");
      const dashboard =
        role === "buyer" ? "Buyer dashboard" : "Seller dashboard";
      await heading(p, dashboard).waitFor();
      if (role === "buyer") {
        await button(p, "Cart").click();
        await p.getByRole("dialog").waitFor();
        await p.keyboard.press("Escape");
        for (const [action, title] of [
          ["My Bids", "My Bids"],
          ["Auction wins", "Auction wins"],
          ["Orders", "Orders"],
        ]) {
          await button(p, action).click();
          await heading(p, title).waitFor();
          await button(p, "Account").click();
        }
      } else {
        await button(p, "New listing").click();
        await heading(p, "New listing").waitFor();
        await p
          .getByText("title", { exact: true })
          .fill(`Fictional lamp ${width}`);
        await p
          .getByText("description", { exact: true })
          .fill("Fictional listing for local verification.");
        await button(p, "Save listing").click();
        const inventory = p.getByRole("region", { name: "Your listings" });
        await inventory.getByText(`Fictional lamp ${width}`).waitFor();
        await heading(p, dashboard).waitFor();
        await inventory
          .getByRole("button", { name: /Edit Fictional lamp/ })
          .click();
        await heading(p, "Edit listing").waitFor();
        await p.goto(base + "/#seller");
        await heading(p, dashboard).waitFor();
      }
      await button(p, "Sign out").click();
      await button(p, `Sign in as a ${role}`).click();
      await auth(p, email);
      await heading(p, dashboard).waitFor();
      await button(p, "Sign out").click();
    }
    await p.goto(base + "/sell");
    await heading(p, "Sell on Relay").waitFor();
    assert.equal(await p.locator(".listing-steps .step-number").count(), 3);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.getByRole("link", { name: "Sign in as a seller" }).click();
    await heading(p, "Sign in as a seller").waitFor();
    await auth(p, `buyer-${width}@demo.test`);
    await p
      .getByRole("alert")
      .getByText(/This is a buyer account/)
      .waitFor();
    assert.equal(
      (await p.context().cookies()).some((c) => c.name === "session"),
      false,
    );
    await p.close();
    console.log(
      `PASS account journeys, private seller inventory and compatibility links at ${width}px`,
    );
  }
} finally {
  await browser.close();
}

const seller = await post("signup", account("seller"));
const buyer = await post("signup", account("buyer"));
assert.equal(seller.data.role, "seller");
assert.equal(buyer.data.role, "buyer");
assert.equal(
  (await post("signup", { ...account("seller"), role: "admin" })).status,
  422,
);
assert.equal(
  (await post("signup", { ...account("seller"), email: "test@demo.com" }))
    .status,
  400,
);
const wrong = await post("login", { ...account("seller"), role: "buyer" });
assert.equal(wrong.status, 403);
assert.match(wrong.data.error, /This is a seller account/);
assert.equal(wrong.cookie, undefined);
const admin = await post("login", {
  email: "studio@demo.test",
  password: "counterpoint",
  role: "seller",
});
const existing = await post("login", {
  email: "maya@demo.test",
  password: "counterpoint",
  role: "buyer",
});
assert.equal(admin.data.role, "admin");
assert.equal(existing.data.role, "buyer");

const fields = {
  title: "Fictional private item",
  description: "Example",
  category: "Power",
  tags: "",
  specs: {},
  kind: "hybrid",
  price: 1000,
  stock: 1,
  starts: new Date(Date.now() - 60000).toISOString(),
  ends: new Date(Date.now() + 3600000).toISOString(),
  floor: 100,
  step: 10,
  reserve: 0,
};
const saved = await post("save", { fields }, seller.cookie);
assert.equal(saved.status, 200);
const id = saved.data.id;
const privateAnswer = await post(
  "check",
  {
    id,
    version: 1,
    question: "What is the listed color?",
  },
  buyer.cookie,
);
assert.equal(privateAnswer.status, 409);
assert.equal(privateAnswer.data.evidence, undefined);
const other = await post("login", {
  email: "seller-320@demo.test",
  password,
  role: "seller",
});
for (const cookie of [other.cookie, admin.cookie]) {
  assert.ok(
    !(await post("seller-inventory", {}, cookie)).data.listings.some(
      (item) => item.id === id,
    ),
  );
  assert.equal((await post("edit", { id }, cookie)).status, 404);
  assert.equal(
    (await post("save", { id, version: 1, fields }, cookie)).status,
    409,
  );
}
assert.equal((await post("save", { fields }, buyer.cookie)).status, 403);
assert.equal((await post("orders", {}, seller.cookie)).status, 403);
assert.equal(
  (await post("draft", { notes: "Example" }, seller.cookie)).status,
  403,
);
assert.equal(
  (await post("bid", { id, amount: 100 }, buyer.cookie)).status,
  409,
);
assert.equal(
  (
    await post(
      "checkout",
      { cart: [{ id, version: 1, price: 1000 }] },
      buyer.cookie,
    )
  ).status,
  409,
);
assert.equal(
  (await post("edit", { id }, seller.cookie)).data.title,
  fields.title,
);
await new Promise((resolve) => setTimeout(resolve, 1050));
const snapshot = await fetch(base + "/api/snapshot").then((r) => r.json());
assert.ok(
  snapshot.rows.length && !snapshot.rows.some((item) => item.id === id),
);
const attempts = await Promise.all(
  Array.from({ length: 10 }, () => post("save", { fields }, seller.cookie)),
);
assert.equal(attempts.filter((r) => r.status === 200).length, 9);
assert.equal(attempts.filter((r) => r.status === 409).length, 1);
console.log(
  "PASS role validation before session, upgrade, owner scope, public isolation and seller quota",
);
const sessions = [seller.cookie];
for (let i = 0; i < 11; i++) {
  const response = await post("login", account("seller"));
  assert.equal(response.status, 200);
  sessions.push(response.cookie);
}
const active = await Promise.all(
  sessions.map((cookie) => post("me", {}, cookie)),
);
assert.equal(active.filter((r) => r.data.role === "seller").length, 10);
const throttled = await Promise.all(
  Array.from({ length: 49 }, () =>
    post("login", { ...account("buyer"), email: "missing@demo.test" }),
  ),
);
assert.ok(throttled.some((r) => r.status === 429 && !r.cookie));
console.log("PASS hosted session and authentication rate limits");
