import assert from "node:assert/strict";
import { pool } from "./lib/db.mjs";
import { setTimeout as sleep } from "node:timers/promises";
assert.equal(
  (await pool.query("select current_database() db")).rows[0].db,
  "market_test",
);
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
async function post(cookie, route, data = {}) {
  const r = await fetch(base + "/api/" + route, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
const [a, b, s] = await Promise.all(
  ["maya", "leo", "studio"].map(async (name) => {
    const r = await post("", "login", {
      email: name + "@demo.test",
      password: "counterpoint",
    });
    assert.equal(r.status, 200);
    return r.cookie;
  }),
);
const item = async (id) =>
  (await pool.query("select * from items where id=$1", [id])).rows[0];
async function lot(seconds, kind = "auction", reserve = 10500) {
  return (
    await pool.query(
      `insert into items(owner,title,description,tags,category,specs,kind,stock,price,starts,ends,floor,step,reserve)
select owner,'Race',description,tags,category,specs,$2,1,case when $2='auction' then null else 50000 end,now()-interval '1 minute',now()+$1*interval '1 second',10000,500,$3 from items limit 1 returning id`,
      [seconds, kind, reserve],
    )
  ).rows[0].id;
}
const bid = (cookie, id, amount) =>
  post(cookie, "bid", { id, amount }).then((r) => r.status);
const id = await lot(90),
  end = (await item(id)).ends;
assert.equal(await bid(s, id, 10000), 403);
assert.equal(await bid(a, id, 9999), 409);
const lock = await pool.connect();
async function hold(id) {
  await lock.query("begin");
  await lock.query("select id from items where id=$1 for update", [id]);
}
await hold(id);
const race = Promise.all([bid(a, id, 10000), bid(b, id, 10000)]);
await sleep(250);
assert.ok(
  (
    await pool.query(
      "select count(*) n from pg_stat_activity where wait_event_type='Lock' and query like 'select * from items%'",
    )
  ).rows[0].n >= 2,
);
await lock.query("commit");
const result = await race;
assert.deepEqual([...result].sort(), [200, 409]);
assert.equal((await item(id)).ends - end, 120000);
const stored = await pool.query(
  "select amount_minor from bids where auction_id=$1",
  [id],
);
assert.deepEqual(stored.rows, [{ amount_minor: 10000 }]);
console.log(
  "Race lot",
  id,
  "| two lock waiters | HTTP",
  result.join(" / "),
  "| saved rows",
  stored.rowCount,
);
console.log("Deadline extension (ms)", (await item(id)).ends - end);
await assert.rejects(
  pool.query(
    "insert into bids(auction_id,buyer,amount_minor,placed) select auction_id,buyer,amount_minor,placed from bids where auction_id=$1",
    [id],
  ),
  { code: "23505" },
);
const [first, last] = result[0] === 200 ? [a, b] : [b, a];
assert.equal(await bid(first, id, 10500), 409);
assert.equal(await bid(last, id, 10499), 409);
assert.equal(await bid(last, id, 10500), 200);
assert.equal((await item(id)).ends - end, 120000);
console.log(
  "PASS equal race under lock, floor, roles, leader, increment, extension",
);
const late = await lot(1);
await hold(late);
const attempt = bid(a, late, 10000);
await sleep(1200);
await lock.query("commit");
lock.release();
assert.equal(await attempt, 409);
assert.equal(await bid(b, late, 10000), 409);
const miss = await lot(90);
await bid(a, miss, 10000);
await pool.query(
  "update items set ends=now()-interval '1 second' where id in ($1,$2)",
  [id, miss],
);
await sleep(1400);
assert.equal((await item(miss)).outcome, "no sale");
assert.equal((await item(id)).outcome, "sold");
const order = (await post(last, "orders")).data.find((x) => x.item === id);
assert.ok(order.won && !order.paid);
const settledStock = (await item(id)).stock;
assert.equal(settledStock, 0);
assert.equal((await post(first, "pay", { id: order.id })).status, 409);
for (let i = 0; i < 2; i++)
  assert.equal((await post(last, "pay", { id: order.id })).status, 200);
assert.equal((await item(id)).stock, 0);
console.log(
  "Winning stock after close",
  settledStock,
  "| after two payment requests",
  (await item(id)).stock,
);
console.log("PASS post-lock expiry, reserve, settlement, scoped Pay Now");
const fixed = await lot(300, "fixed"),
  hybrid = await lot(300, "hybrid");
const buy = (u, ...ids) =>
  post(u, "checkout", {
    cart: ids.map((id) => ({ id, version: 1, price: 50000 })),
  }).then((r) => r.status);
await bid(a, hybrid, 10000);
assert.equal(await buy(b, fixed, hybrid), 409);
assert.equal((await item(fixed)).stock, 1);
assert.deepEqual(
  (await Promise.all([buy(a, fixed), buy(b, fixed)])).sort(),
  [200, 409],
);
const h = await lot(300, "hybrid");
assert.deepEqual(
  (await Promise.all([buy(a, h), bid(b, h, 10000)])).sort(),
  [200, 409],
);
console.log("PASS mixed rollback, stock and Buy Now races");

// Compare exact frame timestamps and payloads across concurrent viewers.
async function frames() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(base + "/api/events", {
      signal: controller.signal,
    });
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let text = "";
    while (text.split("\n\n").length < 4) {
      const part = await reader.read();
      assert.ok(!part.done);
      text += part.value;
    }
    return text
      .split("\n\n")
      .slice(0, 3)
      .map((frame) => JSON.parse(frame.slice(6)));
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
const streams = await Promise.all(Array.from({ length: 12 }, frames));
const shared = streams[0].find((x) =>
  streams.every((s) => s.some((y) => x.now === y.now)),
);
assert.ok(shared);
assert.ok(
  shared.rows.length >= 32 && shared.rows.every((x) => !("reserve" in x)),
);
console.log(
  "PASS 12 SSE clients received a shared snapshot; public rows hide reserve",
);
const fields = {
  title: "Signal",
  description: "Compact",
  category: "Audio",
  tags: "studio",
  specs: { connector: "USB-C" },
  kind: "hybrid",
  stock: 1,
  price: 50000,
  starts: new Date(Date.now() - 60000).toISOString(),
  ends: new Date(Date.now() + 600000).toISOString(),
  floor: 10000,
  step: 500,
  reserve: 10000,
};
assert.equal((await post(a, "save", { fields })).status, 403);
const created = await post(s, "save", { fields });
assert.equal(created.status, 200);
const edit = {
  id: created.data.id,
  version: 1,
  fields: { ...fields, title: "Signal V2" },
};
assert.equal((await post(s, "save", edit)).status, 200);
assert.equal((await post(s, "save", edit)).status, 409);
assert.equal(await bid(a, edit.id, 10000), 200);
assert.equal((await post(s, "save", { ...edit, version: 3 })).status, 409);
assert.equal(
  (await post(a, "history", { id: edit.id })).data[0].buyer,
  undefined,
);
const mail = "new" + Date.now() + "@demo.test";
assert.equal(
  (
    await post("", "signup", {
      email: mail,
      password: "sampleonly",
      role: "admin",
    })
  ).status,
  422,
);
assert.equal(
  (await post("", "signup", { email: mail, password: "sampleonly" })).data.role,
  "buyer",
);
console.log("PASS signup, scoped editing, stale versions, masked history");
await pool.end();
