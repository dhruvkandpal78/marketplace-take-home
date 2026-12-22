import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

assert.match(process.env.COMPOSE_PROJECT_NAME ?? "", /^relay-smoke-\d+-\d+$/);
const origin = "http://127.0.0.1:3000";

async function api(action, { body, cookie, key, status = 200 } = {}) {
  const response = await fetch(`${origin}/api/${action}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status, `Unexpected status for /api/${action}`);
  return { data: await response.json(), response };
}

async function signIn(name) {
  const { response } = await api("login", {
    body: {
      email: `${name}@demo.test`,
      password: "counterpoint",
      role: "buyer",
    },
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "The fictional buyer did not receive a session");
  return cookie;
}

const { data: initial } = await api("snapshot");
const lot = initial.rows.find((item) => item.title === "Arc charger Air");
assert.ok(lot, "The fresh seed must include Arc charger Air");
assert.equal(lot.kind, "auction");
assert.equal(lot.stock, 1);
assert.equal(lot.high, null);
assert.equal(lot.outcome, null);

const [winner, rival] = await Promise.all([signIn("maya"), signIn("leo")]);
const key = randomUUID();
const amount = lot.floor + lot.step; // ₹105 meets the seeded ₹105 reserve.
const body = { id: lot.id, amount };
const { data: accepted } = await api("bid", { body, cookie: winner, key });
assert.equal(accepted.ok, true);
assert.equal(accepted.id, lot.id);
assert.equal(accepted.amount, amount);
assert.ok(Number.isInteger(accepted.bidId) && accepted.bidId > 0);
assert.equal(accepted.version, lot.version + 1);

const equalBid = await api("bid", { body, cookie: rival, key: randomUUID(), status: 409 });
assert.equal(equalBid.data.error, "Minimum ₹110");

const { data: replay } = await api("bid", { body, cookie: winner, key });
assert.deepEqual(replay, accepted, "Same-key replay must return the committed receipt");
console.log("PASS accepted bid, version increment, rejected equal bid, and idempotent receipt replay");

// Let the real seeded deadline elapse, including any extension in the receipt.
const deadline = Date.parse(accepted.ends);
assert.ok(Number.isFinite(deadline) && deadline <= Date.now() + 5 * 60_000);
const observedBy = deadline + 30_000;
let win;
while (Date.now() < observedBy) {
  const { data: orders } = await api("orders", { body: {}, cookie: winner });
  win = orders.find((order) => order.item === lot.id && order.won);
  if (win) break;
  await sleep(2000);
}
assert.ok(win, "The running worker did not create a win after the deadline");
assert.equal(win.amount, amount);
assert.equal(win.paid, false);

let sold;
while (Date.now() < observedBy) {
  const { data: settled } = await api("snapshot");
  sold = settled.rows.find((item) => item.id === lot.id);
  if (sold?.outcome === "sold") break;
  await sleep(500);
}
assert.equal(sold?.outcome, "sold");
assert.equal(sold.stock, 0);
assert.equal(sold.high, amount);
assert.equal(sold.version, accepted.version + 1);

const lateBid = await api("bid", {
  body: { id: lot.id, amount: amount + lot.step },
  cookie: rival,
  key: randomUUID(),
  status: 409,
});
assert.equal(lateBid.data.error, "Auction is not live");
const { data: rivalOrders } = await api("orders", { body: {}, cookie: rival });
assert.ok(!rivalOrders.some((order) => order.item === lot.id));
console.log("PASS Compose worker settled the reserve-met auction, claimed stock, created the winner's unpaid order, and left late bids rejected");
