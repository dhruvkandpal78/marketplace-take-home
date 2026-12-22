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
export async function save(body: any, owner: number, hostedLimit: boolean) {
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
    if (hostedLimit) {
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
          (item.demo_private || item.kind === "fixed" || !expired) &&
          (item.demo_private || item.kind === fields.kind) &&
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
          [...values, owner, true].map((_, i) => "$" + (i + 1)).join(",") +
          ") returning id",
        [...values, owner, true],
      )
    ).rows[0];
  });
}

export async function publish(body: unknown, owner: number) {
  const { id, version } = z
    .strictObject({
      id: money,
      version: money,
    })
    .parse(body);
  return tx(async (c: any) => {
    const {
      rows: [item],
    } = await c.query(
      "select * from items where id=$1 and owner=$2 for update",
      [id, owner],
    );
    if (!item)
      throw Object.assign(new Error("Listing not found"), { status: 404 });
    requireState(
      item.demo_private && item.version === version,
      "Listing already published or changed. Reopen it and review the saved details.",
    );
    requireState(
      item.title.trim() && item.description.trim() && item.stock > 0,
      "Add a title, description and stock before publishing",
    );
    const {
      rows: [state],
    } = await c.query(
      `select starts < ends and ends > clock_timestamp() as open_schedule,
        exists(select 1 from bids where auction_id=$1)
          or exists(select 1 from orders where item=$1) as has_activity
        from items where id=$1`,
      [id],
    );
    requireState(
      !item.outcome && !state.has_activity,
      "Listing has prior activity",
    );
    if (item.kind === "fixed") {
      requireState(item.price > 0, "Add a price before publishing");
    } else {
      requireState(
        state.open_schedule,
        "Set an auction end after its start and in the future",
      );
      requireState(
        item.stock === 1 &&
          item.floor > 0 &&
          item.step > 0 &&
          (item.reserve === 0 || item.reserve >= item.floor) &&
          (item.kind === "auction" ? item.price === null : item.price > 0),
        "Check auction quantity, starting price, increment, reserve and Buy Now price",
      );
    }
    return (
      await c.query(
        "update items set demo_private=false, version=version+1 where id=$1 returning id,version",
        [id],
      )
    ).rows[0];
  });
}
