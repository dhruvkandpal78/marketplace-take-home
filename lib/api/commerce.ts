import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { pool, tx, bid, lock, claim, requireState } from "../db.mjs";
import { integer } from "./validation";

export async function commerce(
  a: "my-bids" | "bid" | "orders" | "pay" | "checkout",
  req: NextApiRequest,
  res: NextApiResponse,
  buyerId: number,
) {
  const b = req.body;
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
      [buyerId],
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
    return res.json(await tx((c: any) => bid(c, id, buyerId, amount, key)));
  }
  if (a === "orders")
    return res.json(
      (
        await pool.query(
          "select o.*, coalesce(o.listing_category, case when i.title=o.title then i.category end) as category from orders o join items i on i.id=o.item where o.buyer=$1 order by o.id desc",
          [buyerId],
        )
      ).rows,
    );
  if (a === "pay") {
    const r = await pool.query(
      "update orders set paid=true where id=$1 and buyer=$2 and won returning id",
      [integer.parse(b.id), buyerId],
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
            item.owner !== buyerId &&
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
          ...(await claim(c, item, buyerId, item.price, false, line.quantity)),
        );
      }
      return ids;
    });
    return res.json({ ok: true, orderIds });
  }
}
