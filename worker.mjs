import { pool, tx, settle } from "./lib/db.mjs";
import { setTimeout as wait } from "node:timers/promises";
for (;;) {
  try {
    const due = await pool.query(
      "select id from items where not demo_private and kind!='fixed' and outcome is null and ends<=now() order by ends limit 100",
    );
    for (const { id } of due.rows) await tx((c) => settle(c, id));
  } catch (e) {
    console.error(e.message);
  }
  await wait(500);
}
