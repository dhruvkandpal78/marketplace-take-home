import type { NextApiResponse } from "next";
import { pool } from "../db.mjs";
import { integer } from "./validation";

const hosted = process.env.RELAY_HOSTED_DEMO === "yes";

const clients = new Set<NextApiResponse>();
let latest: any,
  requested = 0;
let revision = 0;
let refreshing: Promise<void> | undefined;
export function invalidateCatalogue() {
  revision++;
  latest = undefined;
}
export function broadcast(): Promise<void> | undefined {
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

export async function catalogue(
  a: "snapshot" | "events",
  res: NextApiResponse,
) {
  if (a === "snapshot") {
    requested = Date.now();
    if (!latest || Date.now() - latest.now.getTime() > 900) await broadcast();
    return res.json(latest || null);
  }
  if (hosted && clients.size >= 40) return res.status(503).end();
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "X-Accel-Buffering": "no",
  });
  clients.add(res);
  res.on("close", () => clients.delete(res));
  return;
}

export async function history(id: unknown, res: NextApiResponse) {
  return res.json(
    (
      await pool.query(
        "select dense_rank() over(order by first_bid) alias,amount_minor,placed from (select min(id) over(partition by buyer) first_bid,amount_minor,placed from bids where auction_id=$1 and exists(select 1 from items where id=$1 and not demo_private)) history order by amount_minor desc limit 30",
        [integer.parse(id)],
      )
    ).rows,
  );
}
