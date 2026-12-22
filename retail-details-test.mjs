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
    await page.goto("http://127.0.0.1:3000");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Account").click();
    await page
      .getByRole("button", { name: "Sign in as a buyer", exact: true })
      .click();
    await page.locator("[name=email]").fill("maya@demo.test");
    await page.locator("[name=password]").fill("counterpoint");
    await page
      .locator("form button[type=submit]")
      .filter({ hasText: "Sign in" })
      .click();
    await page.getByRole("heading", { name: "Buyer dashboard" }).waitFor();
    async function open(title) {
      await page
        .getByRole("textbox", { name: "Quick product search" })
        .fill(title);
      await page
        .locator(".quick-results")
        .getByRole("button", { name: title, exact: true })
        .click();
      await page.locator(".detail h2").filter({ hasText: title }).waitFor();
    }
    async function ask(question, expected) {
      const panel = page.getByRole("dialog", { name: "Ask Relay" });
      await panel
        .getByRole("textbox", { name: "Product question" })
        .fill(question);
      await button("Check compatibility").click();
      await panel
        .locator(".ask-answer p")
        .filter({ hasText: expected })
        .waitFor();
    }
    await open("Smoke round-frame sunglasses");
    await page.locator(".detail").getByText("20 mm", { exact: true }).waitFor();
    await button("Ask Relay").click();
    assert.equal(await button("Does it supply 45 W?").count(), 0);
    const dialog = page.getByRole("dialog", { name: "Ask Relay" });
    assert.ok(
      (await dialog.boundingBox()).height < 305,
      "Empty chat should fit its content",
    );
    await ask("plastic or metal", /made of acetate/);
    await dialog.locator(".ask-panel-content").evaluate((content) => {
      content.scrollTop = content.scrollHeight;
    });
    const headerTop = (await dialog.getByRole("heading").boundingBox()).y;
    assert.ok(headerTop >= (await dialog.boundingBox()).y);
    await ask("How wide is the bridge?", /measures 20 mm/);
    await ask("Which colors are listed?", /Charcoal.*Amber/);
    await button("Minimize").click();
    await open("Tobacco canvas work tote");
    await button("Ask Relay").click();
    await ask("What is its capacity?", /14 L/);
    await ask("Will my laptop fit?", /doesn’t (?:say|confirm)/);
    await button("Minimize").click();
    await open("Forest task lamp");
    await button("Ask Relay").click();
    await ask("What is the color temperature?", /3000 K/);
    await ask("Is the light cool or warm?", /warm white/);
    await button("Minimize").click();
    await open("Midnight dual-camera smartphone");
    await page
      .locator(".color-variants")
      .getByRole("button", { name: /Silver/ })
      .click();
    await page
      .locator(".detail h2")
      .filter({ hasText: "Silver dual-camera smartphone" })
      .waitFor();
    const photo = page.locator(".gallery-frame img");
    assert.equal(await photo.getAttribute("src"), "/SmartphoneSilver.webp");
    await photo.evaluate((image) => image.decode());
    await button("Show alternate angle").click();
    assert.equal(
      await photo.getAttribute("src"),
      "/SmartphoneSilver-detail.webp",
    );
    await photo.evaluate((image) => image.decode());
    await page.getByRole("button", { name: /Add to cart/ }).click();
    await button("Cart · 1").click();
    await page
      .getByRole("dialog", { name: "Cart" })
      .getByText("Silver dual-camera smartphone", { exact: true })
      .waitFor();
    await button("Review checkout").click();
    await button("Confirm demo payment").click();
    await page.getByRole("heading", { name: "Demo order confirmed" }).waitFor();
    await button("View orders").click();
    const order = page
      .locator(".order-product")
      .filter({ hasText: "Silver dual-camera smartphone" })
      .first();
    await order.getByText("Color: Silver", { exact: true }).waitFor();
    assert.equal(
      await order.locator("img").getAttribute("src"),
      "/SmartphoneSilver.webp",
    );
    await order.locator("img").evaluate((image) => image.decode());
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await open("Loop headphones Max");
    await button("Ask Relay").click();
    await ask("Can I remove the cord?", /detachable cable/);
    await page.getByText("Listing details", { exact: true }).click();
    await page.getByText(/detachable cable.*Seller description/).waitFor();
    await ask("Can I use this under water?", /Unknown/);
    await button("Minimize").click();
    console.log(
      "PASS",
      width,
      "cited Ask Relay answer, unknown detail, eyewear, tote, lamp and ordered variant",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
