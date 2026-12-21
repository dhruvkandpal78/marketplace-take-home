import variants from "../../lib/variants.json";
import {
  alternativeRequest,
  alternatives,
  listingFact,
} from "../../lib/shop-evidence.mjs";
import { publish, save } from "../../lib/editor";
import { evidence, check } from "../../lib/ai";
import { SellerNotesError } from "../../lib/seller-draft.mjs";
import { hasComparison } from "../../lib/buyer-grounding.mjs";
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
  role: z.enum(["buyer", "seller"]).default("buyer"),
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
const sellerDraftCooldowns = new Map<number, number>();
const sellerDraftInterval = 5000;

class SellerDraftCooldown extends Error {
  constructor(readonly seconds: number) {
    super(`Try drafting again in ${seconds} ${seconds === 1 ? "second" : "seconds"}, or keep editing manually.`);
  }
}

function reserveSellerDraft(sellerId: number) {
  const now = Date.now();
  const current = sellerDraftCooldowns.get(sellerId);
  if (current > now)
    throw new SellerDraftCooldown(Math.ceil((current - now) / 1000));

  const until = now + sellerDraftInterval;
  sellerDraftCooldowns.set(sellerId, until);
  setTimeout(() => {
    if (sellerDraftCooldowns.get(sellerId) === until)
      sellerDraftCooldowns.delete(sellerId);
  }, sellerDraftInterval).unref();
}

const clients = new Set<NextApiResponse>();
let latest: any,
  requested = 0;
let revision = 0;
let refreshing: Promise<void> | undefined;
function invalidateCatalogue() {
  revision++;
  latest = undefined;
}
function broadcast(): Promise<void> | undefined {
  if (refreshing) return refreshing;
  if (!clients.size && Date.now() - requested > 3000) return;
  refreshing = (async () => {
    try {
      // Retry if a seller committed while the catalogue query was in flight.
      let frameRevision: number;
      do {
        frameRevision = revision;
        const { rows } =
          await pool.query(`select id,title,description,tags,specs,category,kind,price,stock,starts,ends,floor,step,outcome,version,
exists(select 1 from users where id=i.owner and role='admin' and email='studio@demo.test') as studio,
(select max(amount_minor) from bids where auction_id=i.id) as high from items i where not demo_private order by id desc`);
        const now = (await pool.query("select clock_timestamp() t")).rows[0].t;
        if (frameRevision === revision) latest = { rows, now };
      } while (frameRevision !== revision);
      const frame = "data: " + JSON.stringify(latest) + "\n\n";
      for (const res of clients)
        if (res.writableNeedDrain) {
          clients.delete(res);
          res.end();
        } else res.write(frame);
    } catch {
      for (const res of clients) res.end();
      clients.clear();
    } finally {
      refreshing = undefined;
    }
  })();
  return refreshing;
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
      const { email, password, role } = credentials.parse(b);
      if (hosted && a === "signup" && !email.endsWith("@demo.test"))
        return res.status(400).json({
          error:
            "This demo uses fictional accounts. Sign up with a unique @demo.test address and a password you do not use elsewhere.",
        });
      if (hosted && !authAllowed()) {
        res.setHeader("Retry-After", "60");
        return res.status(429).json({
          error: "Too many demo sign-in attempts. Try again in a minute.",
        });
      }
      const raw = randomBytes(32).toString("hex");
      const actor = await tx(async (c: any) => {
        let u;
        if (a === "signup") {
          if (hosted) {
            await c.query("select pg_advisory_xact_lock(183349)");
            const { rows } = await c.query(
              "select count(*)::int as total from users",
            );
            requireState(
              rows[0].total < 500,
              "The demo has reached its account limit",
            );
          }
          u = (
            await c.query(
              "insert into users(email,password,role) values($1,$2,$3) returning id,role",
              [email, hash(password), role],
            )
          ).rows[0];
        } else {
          u = (await c.query("select * from users where email=$1", [email]))
            .rows[0];
          requireState(
            u && matches(password, u.password),
            "Invalid credentials",
          );
          const accountRole = u.role === "admin" ? "seller" : u.role;
          if (accountRole !== role)
            throw Object.assign(
              new Error(
                `This is a ${accountRole} account. Sign in as a ${accountRole}.`,
              ),
              { status: 403 },
            );
        }
        if (hosted) {
          await c.query("select id from users where id=$1 for update", [u.id]);
          await c.query(
            "delete from sessions where uid=$1 and (expires<=now() or token in (select token from sessions where uid=$1 order by expires desc, token offset 9))",
            [u.id],
          );
        }
        await c.query("insert into sessions(token,uid) values($1,$2)", [
          digest(raw),
          u.id,
        ]);
        return { email, role: u.role };
      });
      res.setHeader(
        "Set-Cookie",
        "session=" +
          raw +
          "; Path=/; HttpOnly; SameSite=Strict" +
          (process.env.RELAY_HOSTED_DEMO === "yes" ? "; Secure" : ""),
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
            "select dense_rank() over(order by first_bid) alias,amount_minor,placed from (select min(id) over(partition by buyer) first_bid,amount_minor,placed from bids where auction_id=$1 and exists(select 1 from items where id=$1 and not demo_private)) history order by amount_minor desc limit 30",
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
    if (a === "me")
      return res.json(u ?? {});
    if (!u) return res.status(401).json({ error: "Sign in first" });
    // Return only this seller's own inventory. Never enumerate other sellers' items here.
    if (a === "seller-inventory") {
      if (u.role !== "admin" && u.role !== "seller")
        return res.status(403).json({ error: "Seller only" });
      const { rows } = await pool.query(
        `select id,title,category,kind,stock,
          case when demo_private then 'Private draft'
            when outcome is not null then outcome
            when stock=0 then 'Out of stock'
            when kind='fixed' then 'Published · ' || stock::text || ' in stock'
            when starts>now() then 'Scheduled'
            when ends<=now() then 'Closing'
            else 'Live'
          end as status
          from items where owner=$1 order by id desc limit 60`,
        [u.id],
      );
      return res.json({ listings: rows });
    }
    // seller routes
    if (a === "save" || a === "publish" || a === "draft" || a === "edit") {
      if (u.role !== "admin" && u.role !== "seller")
        return res.status(403).json({ error: "Seller only" });
      if (a === "save" || a === "publish") {
        const listing =
          a === "publish"
            ? await publish(b, u.id)
            : await save(b, u.id, hosted && u.role === "seller");
        invalidateCatalogue();
        void broadcast();
        return res.json(listing);
      }
      if (a === "edit") {
        const { rows } = await pool.query(
          "select * from items where owner=$1 and id=$2",
          [u.id, integer.parse(b.id)],
        );
        if (!rows[0])
          return res.status(404).json({ error: "Listing not found" });
        return res.json(rows[0]);
      }
      const notes = z.string().max(1200).parse(b.notes);
      try {
        return res.json(await evidence(notes, () => reserveSellerDraft(u.id)));
      } catch (failure) {
        if (failure instanceof SellerDraftCooldown) {
          res.setHeader("Retry-After", failure.seconds);
          return res.status(429).json({ error: failure.message });
        }
        if (failure instanceof SellerNotesError)
          return res.status(422).json({ error: failure.message });
        return res.status(503).json({
          error: "Drafting is temporarily unavailable. Try again or keep editing manually.",
        });
      }
    }
    if (a === "check" && u.role === "buyer") {
      const question = z.string().trim().min(1).max(150).parse(b.question);
      const item = (
        await pool.query(
          "select id,title,category,kind,stock,specs,description,version,owner, exists(select 1 from users where id=items.owner and role='admin' and email='studio@demo.test') as studio, (stock>0 and outcome is null and (kind='fixed' or (starts<=now() and ends>now()))) as available from items where id=$1 and not demo_private",
          [integer.parse(b.id)],
        )
      ).rows[0];
      requireState(item && item.version === b.version, "Refresh listing");
      const fresh = async () =>
        (
          await pool.query(
            "select 1 from items where id=$1 and version=$2 and not demo_private",
            [item.id, item.version],
          )
        ).rowCount;
      const changed = {
        reason: "The listing changed. Ask again for current details.",
      };
      try {
        if (alternativeRequest(question)) {
          const { rows } = await pool.query(
            "select id,title,category,kind,price,stock,outcome,specs from items where not demo_private and category=$1 and kind='fixed' and stock>0 and outcome is null",
            [item.category],
          );
          return res.json(
            (await fresh()) ? alternatives(question, item, rows) : changed,
          );
        }
        // Numeric watt requirements and explicit connector names remain compatibility checks.
        const isRequirement = hasComparison(question);
        const selected =
          item.studio && Object.hasOwn(variants, item.title)
            ? variants[item.title as keyof typeof variants]
            : undefined;
        if (
          item.kind === "fixed" &&
          selected &&
          selected.color === item.specs.color &&
          /\b(?:colou?rs?|come in|available in)\b/i.test(question)
        ) {
          const family = Object.entries(variants).filter(
            ([, value]) => value.family === selected.family,
          );
          const { rows } = await pool.query(
            "select title,stock,outcome,specs from items where not demo_private and title=any($1::text[]) and category=$2 and owner=$3 and kind='fixed'",
            [family.map(([title]) => title), item.category, item.owner],
          );
          item.variants = family.flatMap(([title, variant]) => {
            const matches = rows.filter(
              (row) => row.title === title && row.specs.color === variant.color,
            );
            return matches.length
              ? [
                  {
                    color: variant.color,
                    available: matches.some(
                      (row) => row.stock > 0 && !row.outcome,
                    ),
                  },
                ]
              : [];
          });
        }
        const direct = !isRequirement ? listingFact(question, item) : undefined;
        const result = direct?.evidence?.length
          ? direct
          : await check(question, item);
        return res.json((await fresh()) ? result : changed);
      } catch {
        return res.status(503).json({
          error:
            "Listing evidence is temporarily unavailable. Try again shortly.",
        });
      }
    }
    if (u.role !== "buyer")
      return res.status(403).json({ error: "Buyer only" });
    if (a === "my-bids") {
      const { rows } = await pool.query(
        `with mine as (
          select auction_id, max(amount_minor) as latest, max(placed) as last_bid,
                 jsonb_agg(jsonb_build_object('amount', amount_minor, 'placed', placed)
                   order by placed desc, id desc) as history
          from bids where buyer = $1 group by auction_id
        )
        select i.id, i.title, i.ends as deadline, mine.latest, mine.history, highest.amount_minor as high,
          case
            when i.outcome = 'sold' and mine.latest = highest.amount_minor then 'Won'
            when i.outcome = 'no sale' then 'No sale'
            when i.outcome is not null then 'Ended'
            when i.ends <= statement_timestamp() then 'Awaiting settlement'
            when mine.latest = highest.amount_minor then 'Leading'
            else 'Outbid'
          end as status
        from mine join items i on i.id = mine.auction_id
        cross join lateral (
          select amount_minor from bids where auction_id = i.id
          order by amount_minor desc limit 1
        ) highest
        where not i.demo_private
        order by mine.last_bid desc, i.id desc`,
        [u.id],
      );
      return res.json(rows);
    }
    if (a === "bid") {
      const { id, amount } = z
        .strictObject({ id: integer, amount: integer })
        .parse(b);
      const key = z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,128}$/)
        .parse(req.headers["idempotency-key"]);
      return res.json(await tx((c: any) => bid(c, id, u.id, amount, key)));
    }
    if (a === "orders")
      return res.json(
        (
          await pool.query(
            "select o.*, coalesce(o.listing_category, case when i.title=o.title then i.category end) as category from orders o join items i on i.id=o.item where o.buyer=$1 order by o.id desc",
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
          z.strictObject({
            id: integer,
            version: integer,
            price: integer,
            quantity: z.number().int().min(1).max(50).default(1),
          }),
        )
        .min(1)
        .max(50)
        .parse(b.cart);
      requireState(
        new Set(cart.map((x) => x.id)).size === cart.length,
        "Duplicate item",
      );
      const orderIds = await tx(async (c: any) => {
        const ids: number[] = [];
        for (const line of cart.sort((x, y) => x.id - y.id)) {
          const { item, started, expired, high } = await lock(c, line.id);
          requireState(
            !item.demo_private &&
              item.version === line.version &&
              item.price === line.price &&
              item.owner !== u.id &&
              (item.kind === "fixed" ||
                (item.kind === "hybrid" &&
                  line.quantity === 1 &&
                  started &&
                  !expired &&
                  !high)) &&
              item.stock >= line.quantity,
            "Price or stock changed. Remove the item and add it again.",
          );
          ids.push(
            ...(await claim(c, item, u.id, item.price, false, line.quantity)),
          );
        }
        return ids;
      });
      return res.json({ ok: true, orderIds });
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
