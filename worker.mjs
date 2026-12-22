import { pool, tx, settle } from "./lib/db.mjs";
import { setTimeout as wait } from "node:timers/promises";

const batchSize = 100;
const pollMs = 500;
const retryMs = 5000;
let cursor;
let settlementFailed = false;

for (;;) {
  let delay = pollMs;
  try {
    const due = await pool.query(
      `select id, ends::text as ends from items
       where not demo_private and kind!='fixed' and outcome is null and ends<=now()
         and ($1::timestamptz is null or (ends, id) > ($1::timestamptz, $2::int))
       order by ends, id limit $3`,
      [cursor?.ends ?? null, cursor?.id ?? null, batchSize],
    );
    for (const { id } of due.rows) {
      try {
        await tx((c) => settle(c, id));
      } catch {
        if (!settlementFailed) console.error("Auction settlement failed.");
        settlementFailed = true;
      }
    }

    // Scan past failed lots before restarting from the oldest deadline.
    if (due.rowCount === batchSize) {
      cursor = due.rows.at(-1);
    } else {
      if (settlementFailed) delay = retryMs;
      cursor = undefined;
      settlementFailed = false;
    }
  } catch {
    console.error("Could not scan due auctions.");
    delay = retryMs;
  }
  await wait(delay);
}
