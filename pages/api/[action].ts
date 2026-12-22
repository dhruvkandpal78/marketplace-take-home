import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { digest } from "../../lib/db.mjs";
import { changeSession, findActor } from "../../lib/api/auth";
import { catalogue, history } from "../../lib/api/catalogue";
import { commerce } from "../../lib/api/commerce";
import { checkListing } from "../../lib/api/listing-ai";
import { seller } from "../../lib/api/seller";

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
    if (req.method === "GET" && (a === "snapshot" || a === "events"))
      return await catalogue(a, res);
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    )
      return res.status(403).end();
    const b = req.body;
    const token = digest(req.cookies.session || "");
    if (a === "login" || a === "signup" || a === "logout")
      return await changeSession(a, b, token, res);
    if (a === "history") return await history(b.id, res);

    const u = await findActor(token);
    if (a === "me") return res.json(u ?? {});
    if (!u) return res.status(401).json({ error: "Sign in first" });

    if (
      a === "seller-inventory" ||
      a === "save" ||
      a === "publish" ||
      a === "draft" ||
      a === "edit"
    )
      return await seller(a, b, u, res);
    if (a === "check" && u.role === "buyer") return await checkListing(b, res);
    if (u.role !== "buyer")
      return res.status(403).json({ error: "Buyer only" });
    if (
      a === "my-bids" ||
      a === "bid" ||
      a === "orders" ||
      a === "pay" ||
      a === "checkout"
    )
      return await commerce(a, req, res, u.id);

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
