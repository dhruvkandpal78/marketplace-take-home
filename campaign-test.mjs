import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const targets = [
  "Loop headphones Max",
  "Field camera Max",
  "Arc charger Max",
  "Slate keyboard Max",
];
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 375, height: 812 }
        : { width: 1440, height: 1050 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    await p.goto("http://127.0.0.1:3000");
    await p.locator(".spot").first().waitFor();
    assert.equal(await p.locator(".spot").count(), 4);
    for (const title of targets) {
      const spot = p.getByRole("link", { name: "View " + title, exact: true });
      const rect = await spot.boundingBox();
      assert.ok(rect.width >= 44 && rect.height >= 44);
      if (mobile) await spot.tap();
      else await spot.click();
      await p
        .locator(".detail")
        .getByRole("heading", { name: title, exact: true })
        .waitFor();
      await p.getByRole("button", { name: "Market", exact: true }).click();
    }
    await p.emulateMedia({ reducedMotion: "reduce" });
    for (const title of targets) {
      const spot = p.getByRole("link", { name: "View " + title, exact: true });
      await spot.focus();
      await p.keyboard.press("Enter");
      await p
        .locator(".detail")
        .getByRole("heading", { name: title, exact: true })
        .waitFor();
      await p.getByRole("button", { name: "Market", exact: true }).click();
    }
    await p.locator(".pictured a").first().click();
    await p
      .locator(".detail")
      .getByRole("heading", { name: targets[0], exact: true })
      .waitFor();
    await p.goto("http://127.0.0.1:3000/#item-27");
    await p
      .locator(".detail")
      .getByRole("heading", { name: targets[1], exact: true })
      .waitFor();
    console.log(
      "PASS",
      mobile ? "375 touch" : "1440 pointer",
      "all four routes, keyboard reduced motion, text and hash fallback",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
