import pg from "pg";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const digest = (s) => createHash("sha256").update(s).digest("hex");
export function hash(password, salt = randomBytes(16).toString("hex")) {
  return salt + "." + scryptSync(password, salt, 64).toString("hex");
}
export function matches(p, h) {
  return timingSafeEqual(Buffer.from(hash(p, h.split(".")[0])), Buffer.from(h));
}
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export function requireState(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 409 });
}
// Every writer serializes here. A separate query after any lock wait samples actual database time.
export async function lock(c, id) {
  const item = (
    await c.query("select * from items where id=$1 for update", [id])
  ).rows[0];
  requireState(item, "Listing missing");
  const high = (
    await c.query(
      "select * from bids where auction_id=$1 order by amount_minor desc limit 1",
      [id],
    )
  ).rows[0];
  const clock = (
    await c.query(
      `with t as materialized (select clock_timestamp() as at)
select at::text, at>=starts as started, at>=ends as expired, ends-at<=interval '2 minutes' as extend from items,t where id=$1`,
      [id],
    )
  ).rows[0];
  return { item, high, ...clock };
}
export async function bid(c, id, buyer, amount, key) {
  const { item, high, at, started, expired, extend } = await lock(c, id);
  requireState(!item.demo_private, "Auction is not live");
  // Check for a committed receipt under the same lock as the bid.
  const existing = await c.query(
    "select result from bid_receipts where buyer=$1 and auction_id=$2 and request_key=$3",
    [buyer, id, key],
  );
  if (existing.rowCount) {
    const { result } = existing.rows[0];
    requireState(
      result.amount === amount,
      "Idempotency key already used for a different amount",
    );
    return result;
  }
  requireState(
    item.kind != "fixed" && started && !expired && !item.outcome && item.stock,
    "Auction is not live",
  );
  requireState(
    item.owner !== buyer && high?.buyer !== buyer,
    "Owner or current leader cannot bid",
  );
  const minimum = high ? high.amount_minor + item.step : item.floor;
  requireState(amount >= minimum, "Minimum ₹" + minimum / 100);
  const inserted = await c.query(
    "insert into bids(auction_id,buyer,amount_minor,placed) values($1,$2,$3,$4) returning id",
    [id, buyer, amount, at],
  );
  const updated = await c.query(
    "update items set version=version+1, ends=ends+case when $2 then interval '2 minutes' else interval '0' end where id=$1 returning ends,version",
    [id, extend],
  );
  const bidId = inserted.rows[0].id;
  const result = {
    ok: true,
    id,
    bidId,
    amount,
    acceptedAt: at,
    ...updated.rows[0],
  };
  const receipt = await c.query(
    "insert into bid_receipts(buyer,auction_id,request_key,bid_id,result) values($1,$2,$3,$4,$5) returning result",
    [buyer, id, key, bidId, result],
  );
  return receipt.rows[0].result;
}
// Settlement and checkout are the only inventory claims. Payment never calls this function.
export async function claim(c, item, buyer, amount, won, quantity = 1) {
  const result = await c.query(
    "update items set stock=stock-$3,version=version+1,outcome=case when kind='fixed' then null when $2 then 'sold' else 'bought' end where id=$1 and not demo_private and stock >= $3 and outcome is null",
    [item.id, won, quantity],
  );
  requireState(result.rowCount, "Unavailable");
  const orders = await c.query(
    "insert into orders(buyer,item,title,amount,won,paid,listing_color,listing_category) select $1,$2,$3,$4,$5,$6,$8,$9 from generate_series(1,$7::int) returning id",
    [
      buyer,
      item.id,
      item.title,
      amount,
      won,
      !won,
      quantity,
      typeof item.specs.color === "string" ? item.specs.color : null,
      item.category,
    ],
  );
  return orders.rows.map((row) => row.id);
}
export async function settle(c, id) {
  const { item, high, expired } = await lock(c, id);
  if (item.demo_private || item.kind === "fixed" || item.outcome || !expired)
    return;
  if (high && high.amount_minor >= item.reserve)
    await claim(c, item, high.buyer, high.amount_minor, true);
  else
    await c.query(
      "update items set outcome='no sale',version=version+1 where id=$1",
      [id],
    );
}
