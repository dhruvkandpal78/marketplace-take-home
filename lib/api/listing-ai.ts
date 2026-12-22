import type { NextApiResponse } from "next";
import { z } from "zod";
import variants from "../variants.json";
import {
  alternativeRequest,
  alternatives,
  listingFact,
} from "../shop-evidence.mjs";
import { evidence, check } from "../ai";
import { SellerNotesError } from "../seller-draft.mjs";
import { hasComparison } from "../buyer-grounding.mjs";
import { pool, requireState } from "../db.mjs";
import { integer } from "./validation";

const sellerDraftCooldowns = new Map<number, number>();
const sellerDraftInterval = 5000;

class SellerDraftCooldown extends Error {
  constructor(readonly seconds: number) {
    super(
      `Try drafting again in ${seconds} ${seconds === 1 ? "second" : "seconds"}, or keep editing manually.`,
    );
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

export async function draftListing(
  rawNotes: unknown,
  sellerId: number,
  res: NextApiResponse,
) {
  const notes = z.string().max(1200).parse(rawNotes);
  try {
    return res.json(await evidence(notes, () => reserveSellerDraft(sellerId)));
  } catch (failure) {
    if (failure instanceof SellerDraftCooldown) {
      res.setHeader("Retry-After", failure.seconds);
      return res.status(429).json({ error: failure.message });
    }
    if (failure instanceof SellerNotesError)
      return res.status(422).json({ error: failure.message });
    return res.status(503).json({
      error:
        "Drafting is temporarily unavailable. Try again or keep editing manually.",
    });
  }
}

export async function checkListing(b: any, res: NextApiResponse) {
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
                available: matches.some((row) => row.stock > 0 && !row.outcome),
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
      error: "Listing evidence is temporarily unavailable. Try again shortly.",
    });
  }
}
