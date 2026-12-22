import type { NextApiResponse } from "next";
import { pool } from "../db.mjs";
import { publish, save } from "../editor";
import { broadcast, invalidateCatalogue } from "./catalogue";
import { draftListing } from "./listing-ai";
import { integer } from "./validation";

const hosted = process.env.RELAY_HOSTED_DEMO === "yes";

export async function seller(
  a: "seller-inventory" | "save" | "publish" | "draft" | "edit",
  b: any,
  u: { id: number; role: string },
  res: NextApiResponse,
) {
  if (u.role !== "admin" && u.role !== "seller")
    return res.status(403).json({ error: "Seller only" });
  // Return only this seller's own inventory. Never enumerate other sellers' items here.
  if (a === "seller-inventory") {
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
    if (!rows[0]) return res.status(404).json({ error: "Listing not found" });
    return res.json(rows[0]);
  }
  return draftListing(b.notes, u.id, res);
}
