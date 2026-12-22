import { seedRetail } from "./retail-seed.mjs";
import { settle, tx } from "./lib/db.mjs";
import assert from "node:assert/strict";
import { pool } from "./lib/db.mjs";
import { setTimeout as sleep } from "node:timers/promises";
assert.equal(
  (await pool.query("select current_database() db")).rows[0].db,
  "market_test",
);
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
async function post(cookie, route, data = {}, key = crypto.randomUUID()) {
  const r = await fetch(base + "/api/" + route, {
    method: "POST",
    headers: {
      cookie,
      ...(route === "bid" ? { "Idempotency-Key": key } : {}),
      "content-type": "application/json",
    },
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
      role: name === "studio" ? "seller" : "buyer",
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
// Both lots become due in one commit while the normal worker is running.
const [failedLot, laterLot] = await tx(async (c) => {
  const { rows } = await c.query(`
    insert into items(owner,title,description,tags,category,specs,kind,stock,starts,ends,floor,step,reserve)
    select users.id, fixture.title, '', '', 'Home', '{}', 'auction', 1,
      now()-interval '3 hours', now()-fixture.age, 10000, 500, 10500
    from users cross join (values
      ('Settlement rollback fixture', interval '2 hours'),
      ('Later settlement fixture', interval '1 hour')
    ) as fixture(title,age)
    where email='studio@demo.test'
    returning id, title
  `);
  const failed = rows.find(
    ({ title }) => title === "Settlement rollback fixture",
  );
  const later = rows.find(({ title }) => title === "Later settlement fixture");
  await c.query(
    `insert into bids(auction_id,buyer,amount_minor,placed)
     select lot.id, users.id, 10500, now()-interval '150 minutes'
     from users cross join unnest($1::int[]) as lot(id)
     where email='maya@demo.test'`,
    [[failed.id, later.id]],
  );
  // The order insert fails after claim() updates the lot within its transaction.
  await c.query(`
    alter table orders add constraint settlement_rollback_fixture
    check (title <> 'Settlement rollback fixture')
  `);
  return [failed.id, later.id];
});

async function waitForWorkerSale(id) {
  const deadline = Date.now() + 15000;
  while ((await item(id)).outcome !== "sold") {
    assert.ok(Date.now() < deadline, `Worker did not settle fixture lot ${id}`);
    await sleep(50);
  }
}
async function assertSingleWorkerWin(id) {
  const { outcome, stock, version } = await item(id);
  assert.deepEqual(
    { outcome, stock, version },
    { outcome: "sold", stock: 0, version: 2 },
  );
  const { rows } = await pool.query(
    "select won, paid, amount from orders where item=$1",
    [id],
  );
  assert.deepEqual(rows, [{ won: true, paid: false, amount: 10500 }]);
}

try {
  await waitForWorkerSale(laterLot);
  await assertSingleWorkerWin(laterLot);
  const { outcome, stock, version } = await item(failedLot);
  assert.deepEqual(
    { outcome, stock, version },
    { outcome: null, stock: 1, version: 1 },
  );
  assert.equal(
    (await pool.query("select 1 from orders where item=$1", [failedLot]))
      .rowCount,
    0,
  );
} finally {
  await pool.query(
    "alter table orders drop constraint settlement_rollback_fixture",
  );
}
await waitForWorkerSale(failedLot);
await assertSingleWorkerWin(failedLot);
await assertSingleWorkerWin(laterLot);
console.log(
  "PASS worker isolated a failed order insert, rolled back its lot, settled a later lot once, and retried successfully",
);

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
assert.equal((await post("", "seller-inventory")).status, 401);
assert.equal((await post(a, "seller-inventory")).status, 403);
const inventory = await post(s, "seller-inventory");
assert.equal(inventory.status, 200);
assert.ok(
  inventory.data.listings.some(
    (row) =>
      row.id === created.data.id &&
      row.status === "Private draft" &&
      !Object.hasOwn(row, "reserve"),
  ),
);
const shadowEmail = "other-studio@demo.test";
const shadow = await pool.query(
  "insert into users(email,password,role) select $1,password,'admin' from users where email='studio@demo.test' returning id",
  [shadowEmail],
);
const shadowAuth = await post("", "login", {
  email: shadowEmail,
  role: "seller",
  password: "counterpoint",
});
assert.equal(shadowAuth.status, 200);
assert.deepEqual(
  (await post(shadowAuth.cookie, "seller-inventory")).data.listings,
  [],
);
assert.equal(
  (await post(shadowAuth.cookie, "edit", { id: created.data.id })).status,
  404,
);
assert.equal(
  (await post(s, "edit", { id: created.data.id })).data.owner !==
    shadow.rows[0].id,
  true,
);
console.log(
  "PASS seller inventory isolates owners; buyer and guest are denied",
);
const edit = {
  id: created.data.id,
  version: 1,
  fields: { ...fields, title: "Signal V2" },
};
assert.equal((await post(s, "save", edit)).status, 200);
assert.equal((await post(s, "save", edit)).status, 409);
assert.equal(await bid(a, edit.id, 10000), 409);
assert.deepEqual((await post(a, "history", { id: edit.id })).data, []);
const expiredDraft = await post(s, "save", {
  fields: {
    ...fields,
    starts: new Date(Date.now() - 120000).toISOString(),
    ends: new Date(Date.now() - 60000).toISOString(),
  },
});
assert.equal(expiredDraft.status, 200);
await tx((c) => settle(c, expiredDraft.data.id));
assert.equal((await item(expiredDraft.data.id)).outcome, null);
const publish = (seller, id, version = 1) =>
  post(seller, "publish", { id, version }).then((r) => r.status);
assert.equal(await publish(s, expiredDraft.data.id), 409);
assert.equal(await publish(a, edit.id, 2), 403);
assert.equal(await publish(shadowAuth.cookie, edit.id, 2), 404);
assert.equal(await publish(s, edit.id), 409);
assert.deepEqual(
  (await Promise.all([publish(s, edit.id, 2), publish(s, edit.id, 2)])).sort(),
  [200, 409],
);
const hybridRace = await Promise.all([
  post(a, "checkout", {
    cart: [{ id: edit.id, version: 3, price: fields.price }],
  }),
  post(b, "bid", { id: edit.id, amount: fields.floor }),
]);
assert.deepEqual(hybridRace.map((r) => r.status).sort(), [200, 409]);

const auctionFields = { ...fields, kind: "auction", price: null };
const saveAuction = async (fields) => {
  const saved = await post(s, "save", { fields });
  assert.equal(saved.status, 200);
  return saved.data.id;
};
const auction = await saveAuction(auctionFields);
assert.equal(await bid(a, auction, fields.floor), 409);
assert.equal(await publish(s, auction), 200);
assert.equal(await bid(a, auction, fields.floor), 200);
const scheduled = await saveAuction({
  ...auctionFields,
  starts: new Date(Date.now() + 60000).toISOString(),
});
assert.equal(await publish(s, scheduled), 200);
assert.equal(await bid(a, scheduled, fields.floor), 409);

const waiting = await saveAuction(auctionFields);
const publisherLock = await pool.connect();
try {
  await publisherLock.query("begin");
  await publisherLock.query("select id from items where id=$1 for update", [
    waiting,
  ]);
  const publication = publish(s, waiting);
  let queued;
  for (let i = 0; i < 50 && !queued; i++) {
    await sleep(20);
    ({
      rows: [{ queued }],
    } = await publisherLock.query(
      "select exists(select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%owner=$2 for update') as queued",
    ));
  }
  assert.ok(queued, "Publish must wait on the item row");
  await publisherLock.query(
    "update items set ends=clock_timestamp() where id=$1",
    [waiting],
  );
  await publisherLock.query("commit");
  assert.equal(await publication, 409);
  assert.equal((await item(waiting)).demo_private, true);
} finally {
  await publisherLock.query("rollback");
  publisherLock.release();
}

await pool.query(
  "update items set ends=now()-interval '1 second' where id=any($1::int[])",
  [[auction, edit.id]],
);
await sleep(1400);
assert.equal((await item(auction)).outcome, "sold");
assert.equal((await item(auction)).stock, 0);
assert.equal(
  (await item(edit.id)).outcome,
  hybridRace[0].status === 200 ? "bought" : "sold",
);
assert.equal((await item(edit.id)).stock, 0);
assert.equal(
  (
    await pool.query(
      "select count(*)::int as total from orders where item=any($1::int[])",
      [[auction, edit.id]],
    )
  ).rows[0].total,
  2,
);
assert.equal((await item(expiredDraft.data.id)).outcome, null);
console.log(
  "PASS auction publication ownership, concurrency, post-lock clock, hybrid race and settlement",
);
const publicAuction = await lot(600, "hybrid");
assert.equal(await bid(a, publicAuction, 10000), 200);
assert.equal(
  (await post(s, "save", { ...edit, id: publicAuction, version: 2 })).status,
  409,
);
assert.equal(
  (await post(a, "history", { id: publicAuction })).data[0].buyer,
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
const replayId = await lot(90, "auction", 0);
const before = await item(replayId);
const key = crypto.randomUUID();
const replay = (amount = 10000) =>
  post(a, "bid", { id: replayId, amount }, key);
await pool.query(
  `alter table bid_receipts add constraint simulate_failure check (auction_id <> ${replayId})`,
);
try {
  assert.equal((await replay()).status, 500);
} finally {
  await pool.query("alter table bid_receipts drop constraint simulate_failure");
}
assert.deepEqual(await item(replayId), before);
const [accepted, duplicate] = await Promise.all([replay(), replay()]);
assert.equal(accepted.status, 200);
assert.deepEqual(duplicate, accepted);
assert.equal(Date.parse(accepted.data.ends) - before.ends, 120000);
assert.equal((await item(replayId)).version, before.version + 1);
assert.equal((await replay(10500)).status, 409);
await pool.query(
  "update items set ends=now()-interval '1 second' where id=$1",
  [replayId],
);
await sleep(1400);
const closed = await item(replayId);
assert.equal(closed.outcome, "sold");
assert.deepEqual(await replay(), accepted);
assert.deepEqual(await item(replayId), closed);
assert.equal(
  (await pool.query("select id from bids where auction_id=$1", [replayId]))
    .rowCount,
  1,
);
console.log(
  "PASS bid receipt rollback, concurrent replay and replay after close",
);
// Recreate the prior inventory state in this disposable database.
await pool.query("delete from items where tags like 'retail demo%'");
await pool.query(
  "delete from demo_upgrades where key like 'retail-catalogue-v%' or key like 'retail-facts-v%'",
);
const oldListings = (await pool.query("select * from items order by id")).rows;
const oldOrders = (await pool.query("select * from orders order by id")).rows;
for (let attempt = 0; attempt < 2; attempt++) await tx(seedRetail);
const retailRows = (
  await pool.query("select * from items where tags like 'retail demo%'")
).rows;
assert.equal(retailRows.length, 14);
assert.equal(retailRows.filter((item) => item.kind === "auction").length, 4);
assert.deepEqual(
  (
    await pool.query(
      "select * from items where tags not like 'retail demo%' order by id",
    )
  ).rows,
  oldListings,
);
assert.deepEqual(
  (await pool.query("select * from orders order by id")).rows,
  oldOrders,
);
console.log("PASS non-destructive retail assortment upgrade and rerun");
const overshirt = retailRows.find((x) => x.category === "Apparel");
const phone = retailRows.find(
  (x) => x.category === "Smartphones" && x.kind === "auction",
);
const ask = (item, question) =>
  post(a, "check", { id: item.id, version: item.version, question });
const headset =
  retailRows.find((row) => row.title === "Loop headphones Max") ??
  (
    await pool.query("select id,version from items where title=$1", [
      "Loop headphones Max",
    ])
  ).rows[0];
const citedCord = await ask(headset, "Can I remove the cord?");
assert.equal(citedCord.status, 200);
assert.equal(citedCord.data.verdict, "Yes");
assert.equal(
  citedCord.data.evidence[0].quote,
  "The headset comes with a detachable cable.",
);
assert.equal(citedCord.data.model, undefined);
assert.equal(
  (await ask(headset, "Does this support Bluetooth?")).data.verdict,
  "Unknown",
);
assert.equal(
  (
    await ask(
      { ...headset, version: headset.version + 1 },
      "Can I remove the cord?",
    )
  ).status,
  409,
);
assert.equal(
  (await ask(await item(1), "Does it supply 45 W and support Bluetooth?")).data
    .verdict,
  "Unknown",
);
console.log(
  "PASS Ask Relay answers with public evidence when the local model is offline",
);
const knownColor = await ask(overshirt, "What color is it?");
assert.equal(knownColor.status, 200);
assert.match(knownColor.data.reason, /Tobacco/);
assert.equal(knownColor.data.verdict, undefined);
assert.equal(knownColor.data.evidence[0].label, "Listed color");
const legacyColor = await item(1);
const unknownColor = await ask(legacyColor, "Does it come in blue?");
assert.equal(unknownColor.status, 200);
assert.ok(!unknownColor.data.evidence?.length);
assert.match(unknownColor.data.reason, /doesn’t (?:say|confirm)/i);
const fits = await ask(phone, "Recommend alternatives under ₹20000 with USB-C");
assert.equal(fits.data.recommendations.length, 2);
assert.match(fits.data.recommendations[0].title, /Midnight dual-camera/);
assert.match(fits.data.recommendations[0].why, /USB-C/);
const firstRecommendation = fits.data.recommendations[0].id;
const { price: boundary } = (
  await pool.query("select price from items where id=$1", [firstRecommendation])
).rows[0];
assert.ok(
  !(await ask(phone, `Recommend alternatives under ₹${boundary / 100}`)).data
    .recommendations,
);
assert.equal(
  (await ask(phone, `Recommend alternatives up to ₹${boundary / 100}`)).data
    .recommendations[0].id,
  firstRecommendation,
);
assert.equal(
  (await ask(phone, "Recommend alternatives with USB-C or HDMI")).data
    .recommendations,
  undefined,
);
const noMatch = await ask(phone, "Recommend alternatives under ₹500");
assert.match(noMatch.data.reason, /couldn’t find/);
assert.equal(
  (await ask(phone, "Recommend waterproof alternatives")).data.recommendations,
  undefined,
);
await pool.query("update items set stock=0 where id=any($1::int[])", [
  fits.data.recommendations.map((item) => item.id),
]);
assert.equal(
  (await ask(phone, "Recommend alternatives under ₹20000")).data
    .recommendations,
  undefined,
);
const eyewear = retailRows.find(
  (row) => row.title === "Smoke round-frame sunglasses",
);
assert.match(
  (await ask(eyewear, "plastic or metal")).data.reason,
  /made of acetate/i,
);
const lamp = retailRows.find((row) => row.category === "Home");
const tote = retailRows.find((row) => row.category === "Bags");
assert.match(
  (await ask(eyewear, "How wide is the bridge?")).data.reason,
  /20 mm/,
);
assert.match(
  (await ask(eyewear, "Are these free size?")).data.reason,
  /one size/,
);
assert.match(
  (await ask(lamp, "What is the color temperature?")).data.reason,
  /3000 K/,
);
assert.match(
  (await ask(lamp, "Is the light cool or warm?")).data.reason,
  /warm white/i,
);
assert.match(
  (await ask(tote, "Will my laptop fit?")).data.reason,
  /doesn’t (?:say|confirm)/,
);
assert.match((await ask(tote, "What is its capacity?")).data.reason, /14 L/);
const sand = retailRows.find(
  (row) => row.title === "Sand canvas utility overshirt",
);
const tobaccoBefore = await item(overshirt.id);
const variantCheckout = await post(a, "checkout", {
  cart: [{ id: sand.id, price: sand.price, version: sand.version }],
});
assert.equal(variantCheckout.status, 200);
assert.equal((await item(sand.id)).stock, sand.stock - 1);
assert.deepEqual(await item(overshirt.id), tobaccoBefore);
const ordered = (await post(a, "orders")).data.find(
  (order) => order.id === variantCheckout.data.orderIds[0],
);
assert.equal(ordered.listing_color, "Sand");
assert.equal(ordered.title, sand.title);
assert.equal(ordered.category, "Apparel");
console.log(
  "PASS variant checkout decrements only its inventory and snapshots exact color",
);
console.log(
  "PASS product facts, listed color, scoped recommendations, budget and stock filters",
);
assert.equal((await post("", "my-bids")).status, 401);
assert.equal((await post(s, "my-bids")).status, 403);
const groupedId = await lot(240, "auction", 0);
const activity = (cookie, id) =>
  post(cookie, "my-bids").then((result) =>
    result.data.find((row) => row.id === id),
  );
assert.equal(await activity(a, groupedId), undefined);
assert.equal(await bid(a, groupedId, 10000), 200);
assert.equal(await bid(b, groupedId, 10500), 200);
assert.equal(await bid(a, groupedId, 11000), 200);
const mine = await activity(a, groupedId);
const theirs = await activity(b, groupedId);
assert.equal(mine.status, "Leading");
assert.equal(mine.high, 11000);
assert.equal(mine.latest, 11000);
assert.deepEqual(
  mine.history.map((entry) => entry.amount),
  [11000, 10000],
);
assert.ok(
  mine.history.every(
    (entry) => Object.keys(entry).sort().join(",") === "amount,placed",
  ),
);
assert.equal(theirs.status, "Outbid");
assert.deepEqual(
  theirs.history.map((entry) => entry.amount),
  [10500],
);
assert.equal((await activity(last, id)).status, "Won");
assert.equal((await activity(first, id)).status, "Ended");
assert.equal((await activity(a, miss)).status, "No sale");
await pool.query(
  "update items set ends=clock_timestamp()-interval '1 second' where id=$1",
  [groupedId],
);
const afterDeadline = await activity(a, groupedId);
assert.ok(["Awaiting settlement", "Won"].includes(afterDeadline.status));
await sleep(1300);
assert.equal((await activity(a, groupedId)).status, "Won");
assert.equal((await activity(b, groupedId)).status, "Ended");
console.log(
  "PASS buyer-only grouped My Bids, private history, leading, outbid, won, ended and no sale",
);
await pool.end();
