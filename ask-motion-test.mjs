import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { setTimeout as wait } from "node:timers/promises";

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: mobile ? 375 : 1440, height: 850 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    await page.goto("http://127.0.0.1:3000");
    const header = page.locator("header");
    const nav = (name) => header.getByRole("button", { name, exact: true });
    const auction = nav("Live Auctions");
    assert.equal(await auction.count(), 1);
    const auctionType = await auction.evaluate((node) => {
      const style = getComputedStyle(node);
      return [
        style.fontSize,
        style.fontWeight,
        style.backgroundColor,
        Math.round(node.getBoundingClientRect().top),
      ];
    });
    assert.deepEqual(
      await nav("Deals").evaluate((node) => {
        const style = getComputedStyle(node);
        return [
          style.fontSize,
          style.fontWeight,
          style.backgroundColor,
          Math.round(node.getBoundingClientRect().top),
        ];
      }),
      auctionType,
    );
    if (!mobile) {
      const logo = await nav("Relay").boundingBox();
      const link = await auction.boundingBox();
      assert.ok(
        Math.abs(logo.y + logo.height / 2 - link.y - link.height / 2) < 12,
      );
    }
    await auction.click();
    await page.getByRole("heading", { name: "Active lots" }).waitFor();
    await nav("Account").click();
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
    await auction.click();
    await page.locator(".grid .card").first().click();
    await page.locator(".detail h2").waitFor();
    const widget = page.locator(".ask-relay");
    const launcher = page.getByRole("button", {
      name: "Ask Relay",
      exact: true,
    });
    const box = await widget.boundingBox();
    await widget.evaluate((node) => (node.dataset.testContinuity = "same"));
    if (mobile) await launcher.tap();
    else {
      await launcher.focus();
      await page.keyboard.press("Enter");
    }
    const dialog = page.getByRole("dialog", { name: "Ask Relay" });
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute("data-test-continuity"), "same");
    assert.equal(await launcher.count(), 0);
    const input = dialog.getByRole("textbox", { name: "Product question" });
    assert.ok(await input.evaluate((node) => document.activeElement === node));
    await input.fill("45 W");
    await wait(240);
    const expanded = await dialog.boundingBox();
    assert.ok(expanded.width > box.width * 2);
    assert.ok(Math.abs(box.x + box.width - expanded.x - expanded.width) < 2);
    assert.ok(Math.abs(box.y + box.height - expanded.y - expanded.height) < 2);
    if (mobile) {
      assert.equal(
        await dialog.evaluate(
          (node) => getComputedStyle(node).transitionDuration,
        ),
        "0s",
      );
      await page.touchscreen.tap(1, 1);
      await dialog.waitFor({ state: "hidden" });
    } else {
      await dialog.hover();
      await page.mouse.move(2, 2);
      await wait(550);
      assert.equal(await dialog.count(), 1);
      assert.equal(await input.inputValue(), "45 W");
      await nav("Market").focus(); // Move focus without activating navigation.
      await dialog.hover();
      await page.mouse.move(2, 2);
      await dialog.waitFor({ state: "hidden" });
    }
    if (mobile) await launcher.tap();
    else await launcher.click();
    await input.waitFor({ timeout: 3500 }).catch(async (error) => {
      console.log(
        await widget.innerText(),
        await page
          .locator("main")
          .innerText()
          .then((text) => text.slice(0, 220)),
      );
      throw error;
    });
    assert.equal(await input.inputValue(), "45 W");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(
      await launcher.evaluate((node) => document.activeElement === node),
    );
    if (mobile) await launcher.tap();
    else await launcher.click();
    await dialog.getByRole("button", { name: "Minimize" }).click();
    assert.ok(
      await launcher.evaluate((node) => document.activeElement === node),
    );
    const services = page.getByRole("complementary", {
      name: "Illustrative demo services",
    });
    assert.equal(await services.locator("svg").count(), 4);
    await services.getByText("30-Day Returns", { exact: true }).waitFor();
    await services.getByText("Secure Payments", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        return (
          Math.abs(
            document.querySelector("footer").getBoundingClientRect().bottom -
              innerHeight,
          ) <= 2
        );
      }),
      true,
    );
    await page.screenshot({
      path: ".local/relay-footer-final-" + (mobile ? 375 : 1440) + ".png",
    });
    await services.getByRole("button", { name: /24-hour Support/ }).click();
    await page.getByRole("heading", { name: "Support", exact: true }).waitFor();
    await page.getByText("Shipping and returns", { exact: true }).click();
    await page
      .getByText(/30-day returns are illustrative demo policies/)
      .waitFor();
    console.log(
      "PASS",
      mobile ? "375 touch" : "1440 pointer",
      "header balance, anchored morph, focus, draft retention and dismissal",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
