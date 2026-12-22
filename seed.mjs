import { seedRetail } from "./retail-seed.mjs";
import { pool, tx, hash, matches } from "./lib/db.mjs";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
const hosted = process.env.RELAY_HOSTED_DEMO === "yes";
const sellerPassword = process.env.RELAY_SELLER_PASSWORD;
if (hosted && (!sellerPassword || sellerPassword.length < 20 || sellerPassword === "counterpoint"))
  throw Error("Set a unique RELAY_SELLER_PASSWORD of at least 20 characters");
const fresh = process.argv.includes("--confirm-new-batch");
await tx(async (c) => {
  await c.query("select pg_advisory_xact_lock(183348)");
  if (
    fresh &&
    (process.env.DEMO !== "yes" ||
      (await c.query("select current_database() db")).rows[0].db !==
        "market_demo")
  )
    throw Error("Demo only");
  await c.query(readFileSync("schema.sql", "utf8"));
  const db = (await c.query("select current_database() db")).rows[0].db;
  const isDemo =
    (process.env.DEMO === "yes" && db === "market_demo") ||
    db === "market_test";
  if (hosted) {
    // Move the two old shared buyer fixtures off the publicly known password.
    // Existing private bids and orders remain; their old sessions stop working.
    const { rows } = await c.query(
      "select id,password from users where email in ('maya@demo.test','leo@demo.test') and role='buyer'"
    );
    for (const buyer of rows) {
      if (!matches("counterpoint", buyer.password)) continue;
      await c.query("update users set password=$1 where id=$2", [
        hash(randomBytes(32).toString("hex")), buyer.id,
      ]);
      await c.query("delete from sessions where uid=$1", [buyer.id]);
    }
  }
  if (!fresh && (await c.query("select 1 from users limit 1")).rowCount) {
    if (isDemo) await seedRetail(c);
    return;
  }
  for (const name of ["studio", "maya", "leo"])
    await c.query(
      "insert into users(email,password,role) values($1,$2,$3) on conflict do nothing",
      [
        name + "@demo.test",
        hash(hosted ? (name === "studio" ? sellerPassword : randomBytes(32).toString("hex")) : "counterpoint"),
        name === "studio" ? "admin" : "buyer",
      ],
    );
  for (let i = 0; i < 32; i++) {
    const k = i % 4,
      category = ["Power", "Audio", "Cameras", "Computing"][k];
    const title =
      ["Arc charger", "Loop headphones", "Field camera", "Slate keyboard"][k] +
      " " +
      ["Air", "Mini", "Pro", "Lite", "Go", "Plus", "Max", "One"][i >> 2];
    const specs = [
      { connector: "USB-C", watts: [65, 30, 45, 90, 100, 20, 60, 25][i >> 2] },
      { connector: "3.5 mm" },
      { mount: "M43" },
      { connector: "USB-C" },
    ][k];
    const kind =
      i < 2
        ? "auction"
        : i === 2
          ? "hybrid"
          : i % 8 < 4
            ? "fixed"
            : i % 8 < 6
              ? "auction"
              : "hybrid";
    const row = await c.query(
      `insert into items(owner,title,description,category,tags,specs,kind,price,stock,starts,ends,floor,step,reserve)
values((select id from users where email='studio@demo.test'),$1,$2,$3,$4,$5,$6,$7,$8,now()-interval '1 hour',now()+$9*interval '1 minute',$10,500,$11) returning id,ends`,
      [
        title,
        title === "Loop headphones Max"
          ? "Padded wired over-ear headset. The headset comes with a detachable cable."
          : [
              "Compact desk power adapter",
              "Padded wired over-ear set",
              "Interchangeable lens body only",
              "Low-profile wired board",
            ][k] + " · Edition " + (1 + (i >> 2)),
        category,
        "desk, gear",
        specs,
        kind,
        kind === "auction" ? null : 30000 + i * 2500,
        kind === "fixed" ? 3 : 1,
        i < 3 ? 3 * (i + 1) : 60 * i,
        10000 + i * 500,
        i === 1 ? 90000 : i === 0 ? 10500 : 0,
      ],
    );
    if (i < 3) console.log(row.rows[0]);
  }
  if (isDemo) await seedRetail(c);
});
await pool.end();
