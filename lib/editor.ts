import categories from "./categories.json";
import { z } from "zod";
import { lock, requireState, tx } from "./db.mjs";
const money = z.number().int().min(1).max(1000000000);
const listing = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().min(1).max(900),
  category: z.enum(categories),
  tags: z.string().max(200),
  specs: z.record(
    z.string().regex(/^[a-zA-Z]+$/),
    z.union([z.string().max(50), money]),
  ),
  kind: z.enum(["fixed", "hybrid", "auction"]),
  price: money.nullable(),
  stock: z.number().int().min(1).max(500),
  starts: z.iso.datetime(),
  ends: z.iso.datetime(),
  floor: money,
  step: money,
  reserve: money.or(z.literal(0)),
});
export async function save(body: any, owner: number, demoPrivate: boolean) {
  const { id, version, fields } = z
    .strictObject({
      id: money.optional(),
      version: money.optional(),
      fields: listing,
    })
    .parse(body);
  requireState(
    Date.parse(fields.starts) < Date.parse(fields.ends) &&
      (fields.kind === "fixed" || fields.stock === 1) &&
      (fields.kind === "auction") === (fields.price === null) &&
      (!fields.reserve || fields.reserve >= fields.floor),
    "Check dates, price, reserve and quantity",
  );
  const keys = Object.keys(fields),
    values = Object.values(fields);
  return tx(async (c: any) => {
    if (demoPrivate) {
      // Serialize saves from this seller, including parallel attempts at the quota.
      await c.query("select id from users where id=$1 for update", [owner]);
      requireState(
        Object.keys(fields.specs).length <= 20,
        "Use up to 20 specifications",
      );
      if (!id) {
        const { rows } = await c.query(
          "select count(*)::int as total from items where owner=$1",
          [owner],
        );
        requireState(
          rows[0].total < 10,
          "Each demo seller can save up to 10 listings",
        );
      }
    }
    if (id) {
      const { item, high, expired } = await lock(c, id);
      requireState(
        item.owner === owner &&
          item.version === version &&
          !high &&
          !item.outcome &&
          (item.kind === "fixed" || !expired) &&
          !(await c.query("select 1 from orders where item=$1", [id])).rowCount,
        "Listing locked or stale",
      );
      return (
        await c.query(
          "update items set version=version+1," +
            keys.map((k, i) => k + "=$" + (i + 1)).join(",") +
            " where id=$" +
            (keys.length + 1) +
            " returning id",
          [...values, id],
        )
      ).rows[0];
    }
    return (
      await c.query(
        "insert into items(" +
          keys.join(",") +
          ",owner,demo_private) values (" +
          [...values, owner, demoPrivate]
            .map((_, i) => "$" + (i + 1))
            .join(",") +
          ") returning id",
        [...values, owner, demoPrivate],
      )
    ).rows[0];
  });
}
