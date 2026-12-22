import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  await p.addInitScript(() => {
    const original = Date.now.bind(Date);
    Date.now = () => original() + 86400000;
  });
  await p.goto("http://127.0.0.1:3000");
  await p.locator(".card").first().waitFor();
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await fits();
  await p.screenshot({ path: ".local/mobile.png" });
  await p.getByLabel("Category", { exact: true }).selectOption("Power");
  await p.getByLabel("Search", { exact: true }).fill("charger");
  await p.getByLabel("Sort").selectOption("Ending soon");
  assert.equal(await p.locator(".card").count(), 8);
  const first = p.locator(".card").first();
  assert.match(await first.innerText(), /Arc charger Air/);
  assert.match(
    await first.locator(".relay-listing-status").innerText(),
    /^00:0[12]:/,
  );
  await first.click();
  await fits();
  await p.getByText("Sign in to participate").click();
  await p.locator("input[name=email]").fill("maya@demo.test");
  await p.locator("input[type=password]").fill("counterpoint");
  await p.locator("form button").first().click();
  await p.getByRole("heading", { name: "Buyer dashboard" }).waitFor();
  await p
    .getByRole("textbox", { name: "Quick product search" })
    .fill("Arc charger Air");
  await p
    .locator(".quick-results")
    .getByRole("button", { name: "Arc charger Air", exact: true })
    .click();
  await p.getByRole("button", { name: "Ask Relay", exact: true }).click();
  await p
    .getByPlaceholder("Ask about this product")
    .fill("Does the listing describe it as compact?");
  await p.getByRole("button", { name: "Check compatibility" }).click();
  await p.getByText("The listing doesn’t confirm that detail.").waitFor();
  await p.keyboard.press("Escape");
  const bid = p.locator("#bid-amount");
  const minimum = await bid.getAttribute("placeholder");
  await bid.fill(minimum);
  await p.getByRole("button", { name: "Increase bid" }).click();
  assert.ok(Number(await bid.inputValue()) > Number(minimum));
  await bid.press("ArrowDown");
  assert.equal(await bid.inputValue(), minimum);
  await p.getByText("Place bid").click();
  await p.getByText("Bid accepted").waitFor();
  await fits();
  console.log(
    "PASS 375px grid + detail, skewed clock, model outage and live bid",
  );
} finally {
  await browser.close();
}
