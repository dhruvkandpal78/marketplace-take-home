import test from "node:test";
import assert from "node:assert/strict";
import { sellerSource, verifySellerDraft } from "./lib/seller-draft.mjs";
import { buyerFact, buyerSources, requirement } from "./lib/buyer-grounding.mjs";

test("seller draft is assembled from cited fixture facts only", () => {
  const notes = sellerSource("compact desk charger\n65 W output\nUSB-C port\nwarranty not specified");
  assert.deepEqual(notes.map(row => row.line), [1, 2, 3]);
  const result = verifySellerDraft(
    { titleLine: 1, details: [2, 3, 3], tags: [2, 3], category: "Power" },
    notes,
  );
  assert.equal(result.values.description, "Compact desk charger. 65 W output. USB-C port.");
  assert.deepEqual(result.refs.map(row => row.line), [1, 2, 3]);
  assert.throws(() => verifySellerDraft({ titleLine: 1, details: [9], tags: [2], category: "Power" }, notes), /source/i);
});

test("seller draft rejects contradictory ratings before presenting the result", () => {
  const notes = sellerSource("charger\n65 W output\n30 W output");
  assert.throws(
    () => verifySellerDraft({ titleLine: 1, details: [2, 3], tags: [2], category: "Power" }, notes),
    /confirm the listing wattage/i,
  );
});

test("buyer reply cannot present unrelated or nonexistent citation IDs", () => {
  const sources = buyerSources({ specs: { connector: "3.5 mm" }, description: "The headset comes with a detachable cable." });
  assert.match(buyerFact("Can I remove the cord?", { intent: "fact", citation: 2 }, sources).reason, /detachable cable/);
  assert.equal(buyerFact("Is it waterproof?", { intent: "fact", citation: 2 }, sources), null);
  assert.equal(buyerFact("Can I remove the cord?", { intent: "fact", citation: 900 }, sources), null);
  assert.equal(requirement("Can I use either a 30 W or 45 W device?"), null);
});
