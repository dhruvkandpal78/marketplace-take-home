import type { ComponentProps } from "react";
import ProductGallery from "../ProductGallery";
import variants from "../lib/variants.json";
import { formatSpec, specLabel } from "../lib/shop-evidence.mjs";

type Product = ComponentProps<typeof ProductGallery>["item"] & {
  id: number;
  kind: "auction" | "fixed" | "hybrid";
  studio: boolean;
  specs: Record<string, string | number>;
  stock: number;
  description: string;
  tags: string;
};

export const variantInfo = (item: Pick<Product, "title" | "studio">) =>
  item.studio && Object.hasOwn(variants, item.title)
    ? variants[item.title as keyof typeof variants]
    : undefined;

export default function ProductDetails({
  listing,
  rows,
  open,
}: {
  listing: Product;
  rows: Product[];
  open: (id: number) => void;
}) {
  return (
    <div>
      <ProductGallery key={listing.id} item={listing} />
      {listing.kind === "fixed" && variantInfo(listing) && (
        <fieldset className="color-variants">
          <legend>Color options</legend>
          {rows
            .filter(
              (item) =>
                item.kind === "fixed" &&
                variantInfo(item)?.family === variantInfo(listing)?.family &&
                item.specs.color === variantInfo(item)?.color,
            )
            .sort((a, b) => a.id - b.id)
            .map((item) => {
              const variant = variantInfo(item)!;
              return (
                <button
                  type="button"
                  className="outline"
                  key={item.id}
                  aria-pressed={item.id === listing.id}
                  onClick={() => open(item.id)}
                >
                  <span
                    aria-hidden
                    style={{ backgroundColor: variant.swatch }}
                  />
                  {variant.color}
                  <small>{item.stock > 0 ? "In stock" : "Sold out"}</small>
                </button>
              );
            })}
        </fieldset>
      )}

      <h3>Product details</h3>
      <p>{listing.description}</p>
      {Object.entries(listing.specs).map(([k, v]) => (
        <div className="line" key={k}>
          {specLabel(k)}
          <b>{formatSpec(k, v)}</b>
        </div>
      ))}
      <p>{listing.tags}</p>
    </div>
  );
}
