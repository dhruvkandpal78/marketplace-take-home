import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [1440, 375]) {
    const p = await browser.newPage({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
    });
    await p.goto("http://127.0.0.1:3000/");
    await p.getByRole("link", { name: "Sell on Relay" }).click();
    await p.waitForURL("**/sell");
    await p.getByRole("heading", { name: /ready to publish/i }).waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.getByRole("link", { name: "Open seller workspace" }).click();
    await p
      .getByRole("heading", { name: "Seller sign-in", exact: true })
      .waitFor();
    await p.locator("[name=email]").fill("studio@demo.test");
    await p.locator("[name=password]").fill("counterpoint");
    await p
      .locator("form button[type=submit]")
      .filter({ hasText: "Sign in" })
      .click();
    await p.getByRole("heading", { name: "New listing" }).waitFor();
    await p.goto("http://127.0.0.1:3000/#seller");
    await p.getByRole("heading", { name: "New listing" }).waitFor();
    const inventory = p.getByRole("region", { name: "Your listings" });
    await inventory
      .getByRole("button", { name: /Edit Arc charger Air/ })
      .first()
      .click();
    await p
      .getByRole("heading", { name: "Edit listing", exact: true })
      .waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      "PASS",
      width,
      "seller landing, clear sign-in, seller workspace deep link and narrow viewport",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
