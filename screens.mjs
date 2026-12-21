import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const out = process.env.SHOTS || ".local/shots";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await browser.newPage();
  const size = async (mobile) =>
    p.setViewportSize(
      mobile ? { width: 375, height: 812 } : { width: 1440, height: 1050 },
    );
  await size(false);
  await p.goto("http://127.0.0.1:3000");
  await p.locator(".card").first().waitFor();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  async function shoot(name) {
    for (const mobile of [false, true]) {
      await size(mobile);
      await p.evaluate(async () => {
        window.scrollTo(0, 0);
        await Promise.all([...document.images].map((i) => i.decode()));
      });
      assert.ok(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      await p.screenshot({
        path: out + "/" + name + (mobile ? "-375" : "") + ".png",
        fullPage: name !== "storefront",
      });
    }
    await size(false);
  }
  await shoot("storefront");
  await p.getByLabel("Next products").focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(
    () => document.querySelector(".shelf").scrollLeft > 40,
  );
  await click("Previous products");
  await click("Ending soon");
  await p.locator(".card").first().waitFor();
  assert.match(await p.locator(".card").first().innerText(), /Arc charger Air/);
  await p.locator(".tools").scrollIntoViewIfNeeded();
  await p.screenshot({ path: out + "/catalogue.png" });
  async function login(name) {
    await click("Account");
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
  }
  await login("maya");
  await p.locator("header .logo").click();
  await p.locator(".card").first().click();
  await p.locator("input[type=number]").fill("100");
  await click("Place bid");
  await p.getByText("₹100 high bid").waitFor();
  await p.getByRole("button", { name: "Ask Relay", exact: true }).click();
  await p.getByPlaceholder("Ask about this product").fill("45 W");
  await click("Check compatibility");
  await p.getByText("Compatible", { exact: true }).waitFor({ timeout: 48000 });
  await shoot("auction");
  await click("Account");
  await click("Sign out");
  await login("studio");
  await click("New listing");
  await p
    .locator("textarea")
    .fill(
      "Title: Orbit charger\nDescription: Compact 65 W adapter\nCategory: Power\nTags: USB-C",
    );
  await click("Check evidence");
  await p.getByText("L1 · Title: Orbit charger").waitFor({ timeout: 48000 });
  await shoot("seller");
  console.log(
    "PASS screenshots, 375 and 1440, keyboard shelf, sort CTA, bid and live AI",
  );
} finally {
  await browser.close();
}
