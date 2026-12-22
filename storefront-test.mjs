import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [1440, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.goto("http://127.0.0.1:3000");
    const category = page.getByRole("region", { name: "Shop by category" });
    assert.equal(await category.locator("img").count(), 13);
    for (const label of [
      "Smartphones",
      "Trousers",
      "Apparel",
      "Shoes",
      "Bags",
      "Eyewear",
    ]) {
      await category.getByRole("button", { name: new RegExp(label) }).click();
      await page.locator(".grid .card").first().waitFor();
      assert.ok((await page.locator(".grid .card").count()) > 0);
      await page
        .locator(".grid .card img")
        .first()
        .evaluate((image) => image.decode());
    }

    await category.getByRole("button", { name: /Apparel/ }).click();
    await page
      .locator(".grid .card")
      .filter({
        has: page.getByRole("heading", {
          name: "Canvas utility overshirt",
          exact: true,
        }),
      })
      .waitFor();
    assert.equal(await page.locator(".grid .card").count(), 2);
    await page
      .getByLabel("Category", { exact: true })
      .selectOption("All categories");
    await page.screenshot({
      path: ".local/storefront-" + width + ".png",
      fullPage: true,
    });
    const cards = page.locator(".shelf .pick");
    await cards.nth(7).waitFor();
    const ids = await cards.evaluateAll((nodes) =>
      nodes.map((node) => Number(node.dataset.listingId)),
    );
    assert.equal(new Set(ids).size, 8);
    assert.ok(ids.every((id) => ![25, 26, 27, 28].includes(id)));
    const leadKinds = await cards.evaluateAll((nodes) =>
      nodes.slice(0, 4).map((node) => node.dataset.kind),
    );
    assert.equal(leadKinds.filter((kind) => kind === "fixed").length, 2);
    assert.equal(
      await cards
        .locator("img")
        .evaluateAll(
          (images) =>
            new Set(images.slice(0, 4).map((image) => image.src)).size,
        ),
      4,
    );
    await page.getByRole("link", { name: "View Loop headphones Max" }).click();
    await page
      .locator(".detail h2")
      .filter({ hasText: "Loop headphones Max" })
      .waitFor();
    await page.locator("header .logo").click();
    await click("Ask Relay");
    await page.getByText("Select a listing to ask", { exact: false }).waitFor();
    assert.equal(
      await page
        .getByRole("textbox", { name: "Power or connector requirement" })
        .count(),
      0,
    );
    await page.keyboard.press("Escape");
    assert.equal(
      await page
        .getByRole("button", { name: "Ask Relay", exact: true })
        .evaluate((node) => node === document.activeElement),
      true,
    );
    await page
      .locator("header")
      .getByRole("button", { name: "Live Auctions", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Sign in to bid", exact: true })
      .waitFor();
    await page.locator("header .logo").click();
    await click("Account");
    await page
      .getByRole("button", { name: "Sign in as a buyer", exact: true })
      .click();
    await page.locator("[name=email]").fill("maya@demo.test");
    await page.locator("[name=password]").fill("counterpoint");
    await page.locator("form button").first().click();
    await page.getByRole("heading", { name: "Buyer dashboard" }).waitFor();
    const topNav = page.locator("header nav");
    await click("My Bids");
    if (width === 1440)
      await page
        .getByText("You haven’t placed any bids yet.", { exact: false })
        .waitFor();
    assert.equal(
      await topNav
        .getByRole("button", { name: "My wins", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("navigation", { name: "Bid activity" })
      .getByRole("button", { name: "Wins", exact: true })
      .click();
    await page.getByRole("heading", { name: "Auction wins" }).waitFor();
    await page.locator("header .logo").click();
    const phoneCard = cards.filter({ hasText: "Smartphones" }).first();
    const phoneId = Number(await phoneCard.getAttribute("data-listing-id"));
    const title = await phoneCard.locator("h3").innerText();
    await phoneCard.click();
    await page.locator(".detail h2").filter({ hasText: title }).waitFor();
    await click("Ask Relay");
    const panel = page.getByRole("dialog", { name: "Ask Relay" });
    await panel.getByText(title, { exact: true }).waitFor();
    // Stub inference only to verify the frontend forwards the real listing ID and presents returned evidence.
    await page.route("**/api/check", async (route) => {
      const body = route.request().postDataJSON();
      assert.equal(body.id, phoneId);
      assert.ok(body.version >= 1);
      assert.equal(body.question, "USB-C");
      await route.fulfill({
        json: {
          verdict: "Incompatible",
          reason: "Yes. The listed connector is USB-C.",
          evidence: [
            {
              label: "Connector",
              value: "USB-C",
              source: "Product specifications",
            },
          ],
        },
      });
    });
    await panel.getByPlaceholder("Ask about this product").fill("USB-C");
    await click("Check compatibility");
    await panel
      .getByText("Yes. The listed connector is USB-C.", { exact: false })
      .waitFor();
    await panel.getByText("Listing details", { exact: true }).click();
    await panel.getByText(/USB-C · Product specifications/).waitFor();
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    const header = page.locator("header");
    await page.unroute("**/api/check");
    const productSearch = header.getByRole("textbox", {
      name: "Quick product search",
    });
    await productSearch.fill("Forest compact smartphone");
    await header
      .getByRole("button", { name: "Forest compact smartphone", exact: true })
      .click();
    await click("Ask Relay");
    await panel
      .getByRole("textbox", { name: "Product question" })
      .fill("Recommend alternatives under ₹20000 with USB-C");
    await click("Check compatibility");
    await panel
      .getByRole("button", {
        name: "Midnight dual-camera smartphone",
        exact: true,
      })
      .click();
    await page
      .locator(".detail h2")
      .filter({ hasText: "Midnight dual-camera smartphone" })
      .waitFor();

    await header
      .getByRole("button", { name: "Live Auctions", exact: true })
      .click();
    await page.getByRole("heading", { name: "Active lots" }).waitFor();
    assert.ok((await page.locator(".card").count()) > 0);
    assert.equal(
      await page
        .locator(".card")
        .getByText("Fixed price", { exact: true })
        .count(),
      0,
    );
    await header.getByRole("button", { name: "Deals", exact: true }).click();
    await page.getByRole("heading", { name: "Eligible listings" }).waitFor();
    assert.equal(await page.locator(".card").count(), 4);
    const quick = header.getByRole("textbox", { name: "Quick product search" });
    await quick.fill("Indigo straight-leg trousers");
    await header
      .getByRole("button", {
        name: "Indigo straight-leg trousers",
        exact: true,
      })
      .click();
    const gallery = page.locator(".gallery-frame img");
    const firstImage = await gallery.getAttribute("src");
    await click("Show alternate angle");
    assert.notEqual(await gallery.getAttribute("src"), firstImage);
    await gallery.evaluate((img) => img.decode());
    await page.getByRole("button", { name: /Add to cart/ }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "added to cart" })
      .waitFor();
    const hybrid = width === 1440 ? "Field camera Air" : "Slate keyboard Mini";
    await quick.fill(hybrid);
    await header.getByRole("button", { name: hybrid, exact: true }).click();
    await page.getByRole("button", { name: /Buy Now ·/ }).click();
    await click("Cart · 2");
    const drawer = page.getByRole("dialog", { name: "Cart" });
    await drawer
      .getByLabel("Quantity for Indigo straight-leg trousers")
      .selectOption("2");
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await click("Cart · 3");
    await click("Review checkout");
    await page.getByRole("heading", { name: "Review checkout" }).waitFor();
    await click("Confirm demo payment");
    await page.getByRole("heading", { name: "Demo order confirmed" }).waitFor();
    assert.equal(
      (await page.getByText(/Order references/).innerText()).match(/#/g).length,
      3,
    );
    await page
      .locator("footer")
      .getByRole("button", { name: "Frequently asked questions" })
      .click();
    await page.getByText("Shipping and returns", { exact: true }).click();
    await page.getByText(/does not ship physical goods/).waitFor();
    const lotTitle = width === 1440 ? "Arc charger Air" : "Loop headphones Air";
    await quick.fill(lotTitle);
    await header.getByRole("button", { name: lotTitle, exact: true }).click();
    const bidInput = page.locator("input[type=number]");
    await bidInput.fill(await bidInput.getAttribute("placeholder"));
    await click("Place bid");
    await page.getByText("Bid accepted", { exact: true }).waitFor();
    await click("Account");
    await click("My Bids");
    const activity = page
      .locator(".my-bids article")
      .filter({ hasText: lotTitle });
    await activity.getByText("Leading", { exact: true }).waitFor();
    await activity.getByText("Your bid history (1)").click();
    await activity.locator("li").waitFor();
    await activity.getByRole("button", { name: "View listing" }).click();
    await page.locator(".detail h2").filter({ hasText: lotTitle }).waitFor();
    console.log(
      "PASS",
      width,
      "auction and deals views, quick search, distinct gallery angles, mixed cart quantities, mock checkout and support",
    );
    console.log(
      "PASS",
      width,
      "shelf variety, product routes, missing context, keyboard dismissal and scoped evidence display",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
