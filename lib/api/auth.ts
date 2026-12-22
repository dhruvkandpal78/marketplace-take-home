import type { NextApiResponse } from "next";
import { pool, tx, digest, matches, hash, requireState } from "../db.mjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";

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

export async function changeSession(
  a: "login" | "signup" | "logout",
  b: unknown,
  token: string,
  res: NextApiResponse,
) {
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
        requireState(u && matches(password, u.password), "Invalid credentials");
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
  await pool.query("delete from sessions where token=$1", [token]);
  res.setHeader("Set-Cookie", "session=; Path=/; Max-Age=0; HttpOnly");
  return res.json({});
}

export async function findActor(token: string) {
  return (
    await pool.query(
      "select id,email,role from sessions join users on uid=id where token=$1 and expires>now()",
      [token],
    )
  ).rows[0];
}
