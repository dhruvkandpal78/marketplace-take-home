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

async function verifyPublication(sellerPage, title, width, kind = "fixed") {
  const visitor = await browser.newPage();
  const buyerPage = await browser.newPage();
  try {
    const inventory = await sellerPage.evaluate(async () =>
      fetch("/api/seller-inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).then((response) => response.json()),
    );
    const { id, status } = inventory.listings.find(
      (row) => row.title === title,
    );
    assert.equal(status, "Private draft");
    const link = base + "/#item-" + id;
    await visitor.goto(link);
    await visitor.waitForFunction(() => location.hash === "");
    const search = visitor.getByRole("textbox", {
      name: "Quick product search",
    });
    await search.fill(title);
    await visitor
      .getByText("No matches. Try a product name or category.")
      .waitFor();
    assert.equal(await heading(visitor, title).count(), 0);

    const publish = button(sellerPage, "Publish listing");
    await sellerPage
      .getByText(/Publishing makes the saved listing visible to anyone/)
      .waitFor();
    await sellerPage
      .getByLabel("title", { exact: true })
      .fill(title + " edited");
    assert.equal(await publish.isDisabled(), true);
    await sellerPage.getByLabel("title", { exact: true }).fill(title);
    await publish.click();
    await sellerPage.getByText("Listing published", { exact: true }).waitFor();
    if (kind === "fixed")
      await sellerPage.getByText("Published · 1 in stock").waitFor();

    // The already-open anonymous tab picks up the listing through the feed.
    await button(visitor, title).click();
    await heading(visitor, title).waitFor();
    await visitor.goto(link);
    await heading(visitor, title).waitFor();

    await buyerPage.goto(base);
    await button(buyerPage, "Account").click();
    await button(buyerPage, "Sign in as a buyer").click();
    await auth(buyerPage, `buyer-${width}@demo.test`);
    await heading(buyerPage, "Buyer dashboard").waitFor();
    await buyerPage.goto(link);
    await heading(buyerPage, title).waitFor();
    if (kind === "auction") {
      await buyerPage.locator("#bid-amount").fill("100");
      await button(buyerPage, "Place bid").click();
      await buyerPage.getByText("Bid accepted", { exact: true }).waitFor();
      console.log("PASS browser private auction → public listing → buyer bid");
      return;
    }
    await buyerPage
      .getByRole("button", {
        name: kind === "hybrid" ? /^Buy Now/ : /^Add to cart/,
      })
      .click();
    await buyerPage.getByRole("button", { name: /^Cart/ }).click();
    await button(buyerPage, "Review checkout").click();
    await button(buyerPage, "Confirm demo payment").click();
    await heading(buyerPage, "Demo order confirmed").waitFor();
    console.log(
      "PASS browser private draft → public search and detail → simulated buyer order",
    );
  } finally {
    await visitor.close();
    await buyerPage.close();
  }
}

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
        await button(p, "Save private draft").click();
        const inventory = p.getByRole("region", { name: "Your listings" });
        await inventory.getByText(`Fictional lamp ${width}`).waitFor();
        await heading(p, dashboard).waitFor();
        await inventory
          .getByRole("button", { name: /Edit Fictional lamp/ })
          .click();
        await heading(p, "Edit listing").waitFor();
        if (width === 1440) {
          await verifyPublication(p, `Fictional lamp ${width}`, width);
          for (const kind of ["auction", "hybrid"]) {
            const title = "Fictional lamp " + kind;
            await button(p, "New listing").click();
            await p.getByLabel("title", { exact: true }).fill(title);
            await p
              .getByLabel("description", { exact: true })
              .fill("Fictional browser fixture.");
            await p.getByRole("combobox", { name: /^kind/ }).selectOption(kind);
            await button(p, "Save private draft").click();
            await inventory
              .getByRole("button", { name: "Edit " + title, exact: false })
              .click();
            await p
              .getByText(/auction schedule and accepted bids will be public/)
              .waitFor();
            if (kind === "hybrid")
              await p.getByText(/Buy Now while the auction is live/).waitFor();
            await verifyPublication(p, title, width, kind);
          }
        }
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
const legacy = (
  await post("seller-inventory", {}, admin.cookie)
).data.listings.find((row) => row.title === "Legacy private lamp");
assert.equal(legacy.status, "Private draft");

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
assert.equal(
  (await post("publish", { id, version: 2 }, seller.cookie)).status,
  409,
);
assert.equal(
  (await post("publish", { id, version: 1 }, buyer.cookie)).status,
  403,
);
assert.equal((await post("publish", { id, version: 1 })).status, 401);
const fixedFields = {
  ...fields,
  kind: "fixed",
  title: "Fictional amp publication",
  specs: { color: "Blue" },
};
const fixed = (await post("save", { fields: fixedFields }, seller.cookie)).data
  .id;
assert.equal(
  (
    await post(
      "save",
      {
        id: fixed,
        version: 1,
        fields: { ...fixedFields, description: "   " },
      },
      seller.cookie,
    )
  ).status,
  200,
);
assert.equal(
  (await post("publish", { id: fixed, version: 2 }, seller.cookie)).status,
  409,
);
assert.equal(
  (
    await post(
      "save",
      {
        id: fixed,
        version: 2,
        fields: fixedFields,
      },
      seller.cookie,
    )
  ).status,
  200,
);
assert.equal(
  (await post("publish", { id: fixed, version: 2 }, seller.cookie)).status,
  409,
);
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
  assert.equal(
    (await post("publish", { id: fixed, version: 3 }, cookie)).status,
    404,
  );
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
const publication = await Promise.all(
  [1, 2].map(() => post("publish", { id: fixed, version: 3 }, seller.cookie)),
);
assert.deepEqual(publication.map((r) => r.status).sort(), [200, 409]);
const publicRows = (await fetch(base + "/api/snapshot").then((r) => r.json()))
  .rows;
assert.equal(publicRows.find((row) => row.id === fixed).version, 4);
assert.ok(!publicRows.some((row) => row.id === id || row.id === legacy.id));
assert.equal(
  (await post("save", { id: fixed, version: 4, fields }, seller.cookie)).status,
  409,
);
const question = {
  id: fixed,
  version: 4,
  question: "What is the listed color?",
};
assert.equal(
  (await post("check", { ...question, version: 3 }, buyer.cookie)).status,
  409,
);
const publicAnswer = await post("check", question, buyer.cookie);
assert.equal(publicAnswer.status, 200);
assert.match(JSON.stringify(publicAnswer.data.evidence), /Blue/);
assert.equal(
  (
    await post(
      "checkout",
      {
        cart: [{ id: fixed, version: 3, price: fixedFields.price }],
      },
      buyer.cookie,
    )
  ).status,
  409,
);
const revisedFields = { ...fixedFields, price: 1200, stock: 2 };
const update = { id: fixed, version: 4, fields: revisedFields };
assert.equal((await post("save", update, other.cookie)).status, 409);
assert.equal((await post("save", update, seller.cookie)).status, 200);
const revisedRows = (await fetch(base + "/api/snapshot").then((r) => r.json()))
  .rows;
const revised = revisedRows.find((row) => row.id === fixed);
assert.deepEqual([revised.version, revised.price, revised.stock], [5, 1200, 2]);
const buy = (version, price, quantity, cookie = buyer.cookie) =>
  post("checkout", { cart: [{ id: fixed, version, price, quantity }] }, cookie);
assert.equal((await buy(4, fixedFields.price, 1)).status, 409);
assert.equal((await buy(5, fixedFields.price, 1)).status, 409);
assert.equal((await buy(5, revisedFields.price, 3)).status, 409);
assert.equal((await buy(5, revisedFields.price, 1, seller.cookie)).status, 403);
assert.equal((await buy(5, revisedFields.price, 1)).status, 200);
assert.equal(
  (await post("save", { ...update, version: 6 }, seller.cookie)).status,
  409,
);
assert.equal((await buy(6, revisedFields.price, 1)).status, 200);
assert.equal((await buy(7, revisedFields.price, 1)).status, 409);
console.log(
  "PASS published owner edit, current price and stock, and post-order lock",
);
const attempts = await Promise.all(
  Array.from({ length: 10 }, () => post("save", { fields }, seller.cookie)),
);
assert.equal(attempts.filter((r) => r.status === 200).length, 8);
assert.equal(attempts.filter((r) => r.status === 409).length, 2);
console.log(
  "PASS roles, owner scope, private auction, publish completeness, stale versions, cache refresh and shared draft/published quota",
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
