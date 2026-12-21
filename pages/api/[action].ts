import { save } from "../../lib/editor";
import { evidence, check } from "../../lib/ai";
import type { NextApiRequest, NextApiResponse } from "next";
import {
  pool,
  tx,
  bid,
  digest,
  matches,
  hash,
  lock,
  claim,
  requireState,
} from "../../lib/db.mjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
const integer = z.number().int().positive().max(2000000000);
const credentials = z.strictObject({
  email: z.email().max(150).toLowerCase(),
  password: z.string().min(8).max(100),
});
const hosted = process.env.RELAY_HOSTED_DEMO === "yes";
let authWindow = 0;
let authAttempts = 0;
// Bound synchronous password work on the single free demo instance. Per-user
// limits and a durable rate limiter would be required for a production launch.
function authAllowed() {
  const now = Date.now();
  if (now >= authWindow) {
    authWindow = now + 60000;
    authAttempts = 0;
  }
  return ++authAttempts <= 48;
}
const clients = new Set<NextApiResponse>();
let latest: any,
  requested = 0;
let busy = false;
async function broadcast() {
  if (busy || (!clients.size && Date.now() - requested > 3000)) return;
  busy = true;
  try {
    const { rows } =
      await pool.query(`select id,title,description,tags,specs,category,kind,price,stock,starts,ends,floor,step,outcome,version,
(select max(amount_minor) from bids where auction_id=i.id) as high from items i order by id desc`);
    const now = (await pool.query("select clock_timestamp() t")).rows[0].t;
    latest = { rows, now };
    const frame = "data: " + JSON.stringify({ rows, now }) + "\n\n";
    for (const res of clients)
      if (res.writableNeedDrain) {
        clients.delete(res);
        res.end();
      } else res.write(frame);
  } catch {
    for (const res of clients) res.end();
    clients.clear();
  } finally {
    busy = false;
  }
}
setInterval(broadcast, 650).unref();
export const config = {
  api: { responseLimit: false, bodyParser: { sizeLimit: "32kb" } },
};
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const a = req.query.action;
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET" && a === "snapshot") {
      requested = Date.now();
      if (!latest || Date.now() - latest.now.getTime() > 900) await broadcast();
      return res.json(latest || null);
    }
    if (req.method === "GET" && a === "events") {
      if (hosted && clients.size >= 40) return res.status(503).end();
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      });
      clients.add(res);
      res.on("close", () => clients.delete(res));
      return;
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    )
      return res.status(403).end();
    const b = req.body;
    const token = digest(req.cookies.session || "");
    if (a === "login" || a === "signup") {
      const { email, password } = credentials.parse(b);
      if (hosted && a === "signup" && !email.endsWith("@demo.test"))
        return res.status(400).json({ error: "This demo uses fictional accounts. Sign up with a unique @demo.test address and a password you do not use elsewhere." });
      if (hosted && !authAllowed()) {
        res.setHeader("Retry-After", "60");
        return res.status(429).json({ error: "Too many demo sign-in attempts. Try again in a minute." });
      }
      const raw = randomBytes(32).toString("hex");
      const actor = await tx(async (c: any) => {
        const u = (
          a === "signup"
            ? await c.query(
                "insert into users(email,password) values($1,$2) returning *",
                [email, hash(password)],
              )
            : await c.query("select * from users where email=$1", [email])
        ).rows[0];
        requireState(u && matches(password, u.password), "Invalid credentials");
        await c.query("insert into sessions(token,uid) values($1,$2)", [
          digest(raw),
          u.id,
        ]);
        return { email, role: u.role };
      });
      res.setHeader(
        "Set-Cookie",
        "session=" + raw + "; Path=/; HttpOnly; SameSite=Strict" + (process.env.RELAY_HOSTED_DEMO === "yes" ? "; Secure" : ""),
      );
      return res.json(actor);
    }
    if (a === "logout") {
      await pool.query("delete from sessions where token=$1", [token]);
      res.setHeader("Set-Cookie", "session=; Path=/; Max-Age=0; HttpOnly");
      return res.json({});
    }
    if (a === "history")
      return res.json(
        (
          await pool.query(
            "select dense_rank() over(order by first_bid) alias,amount_minor,placed from (select min(id) over(partition by buyer) first_bid,amount_minor,placed from bids where auction_id=$1) history order by amount_minor desc limit 30",
            [integer.parse(b.id)],
          )
        ).rows,
      );
    const u = (
      await pool.query(
        "select id,email,role from sessions join users on uid=id where token=$1 and expires>now()",
        [token],
      )
    ).rows[0];
    if (a === "me") return res.json(u || {});
    if (!u) return res.status(401).json({ error: "Sign in first" });
    // seller routes
    if (a === "save" || a === "draft" || a === "edit") {
      if (u.role !== "admin")
        return res.status(403).json({ error: "Seller only" });
      if (a === "save") return res.json(await save(b, u.id));
      if (a === "edit")
        return res.json(
          (
            await pool.query("select * from items where owner=$1 and id=$2", [
              u.id,
              integer.parse(b.id),
            ])
          ).rows[0] || {},
        );
      const notes = z.string().min(4).max(1200).parse(b.notes);
      try {
        return res.json(await evidence(notes));
      } catch {
        return res.status(503).json({
          error: "Model unavailable or unsupported evidence. Edit manually.",
        });
      }
    }
    if (a === "check" && u.role === "buyer") {
      const question = z.string().trim().min(1).max(150).parse(b.question);
      const item = (
        await pool.query("select id,specs,version from items where id=$1", [
          integer.parse(b.id),
        ])
      ).rows[0];
      requireState(item && item.version === b.version, "Refresh listing");
      try {
        const result = await check(question, item);
        if (
          !(
            await pool.query("select 1 from items where id=$1 and version=$2", [
              item.id,
              item.version,
            ])
          ).rowCount
        )
          return res.json({ verdict: "Unknown", reason: "Listing changed" });
        return res.json(result);
      } catch {
        return res
          .status(503)
          .json({ error: "Local model unavailable. Check specs manually." });
      }
    }
    if (u.role !== "buyer")
      return res.status(403).json({ error: "Buyer only" });
    if (a === "bid") {
      const { id, amount } = z
        .strictObject({ id: integer, amount: integer })
        .parse(b);
      await tx((c: any) => bid(c, id, u.id, amount));
      return res.json({ ok: true });
    }
    if (a === "orders")
      return res.json(
        (
          await pool.query(
            "select * from orders where buyer=$1 order by id desc",
            [u.id],
          )
        ).rows,
      );
    if (a === "pay") {
      const r = await pool.query(
        "update orders set paid=true where id=$1 and buyer=$2 and won returning id",
        [integer.parse(b.id), u.id],
      );
      requireState(r.rowCount, "Win missing");
      return res.json({ ok: true });
    }
    if (a === "checkout") {
      const cart = z
        .array(
          z.strictObject({ id: integer, version: integer, price: integer }),
        )
        .min(1)
        .max(50)
        .parse(b.cart);
      requireState(
        new Set(cart.map((x) => x.id)).size === cart.length,
        "Duplicate item",
      );
      await tx(async (c: any) => {
        for (const line of cart.sort((x, y) => x.id - y.id)) {
          const { item, started, expired, high } = await lock(c, line.id);
          requireState(
            item.version === line.version &&
              item.price === line.price &&
              item.owner !== u.id &&
              (item.kind === "fixed" ||
                (item.kind === "hybrid" && started && !expired && !high)),
            "Cart changed. Remove and re-add.",
          );
          await claim(c, item, u.id, item.price, false);
        }
      });
      return res.json({ ok: true });
    }
    res.status(404).end();
  } catch (e: any) {
    const status =
      e instanceof z.ZodError
        ? 422
        : e.status || (e.code === "23505" ? 409 : 500);
    if (status === 500) console.error(e.message);
    res.status(status).json({
      error: e.status
        ? e.message
        : status === 422
          ? "Check input values"
          : status === 409
            ? "Already exists"
            : "Please try again",
    });
  }
}
