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
export async function bid(c, id, buyer, amount) {
  const { item, high, at, started, expired, extend } = await lock(c, id);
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
  await c.query(
    "insert into bids(auction_id,buyer,amount_minor,placed) values($1,$2,$3,$4)",
    [id, buyer, amount, at],
  );
  await c.query(
    "update items set version=version+1, ends=ends+case when $2 then interval '2 minutes' else interval '0' end where id=$1",
    [id, extend],
  );
}
// Settlement and checkout are the only inventory claims. Payment never calls this function.
export async function claim(c, item, buyer, amount, won) {
  const result = await c.query(
    "update items set stock=stock-1,version=version+1,outcome=case when kind='fixed' then null when $2 then 'sold' else 'bought' end where id=$1 and stock>0 and outcome is null",
    [item.id, won],
  );
  requireState(result.rowCount, "Unavailable");
  await c.query(
    "insert into orders(buyer,item,title,amount,won,paid) values($1,$2,$3,$4,$5,$6)",
    [buyer, item.id, item.title, amount, won, !won],
  );
}
export async function settle(c, id) {
  const { item, high, expired } = await lock(c, id);
  if (item.kind === "fixed" || item.outcome || !expired) return;
  if (high && high.amount_minor >= item.reserve)
    await claim(c, item, high.buyer, high.amount_minor, true);
  else
    await c.query(
      "update items set outcome='no sale',version=version+1 where id=$1",
      [id],
    );
}
