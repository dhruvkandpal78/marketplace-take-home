import categories from "./lib/categories.json";
import assortment from "./lib/assortment.json";
export const productArt = (title: string) =>
  Object.hasOwn(assortment, title)
    ? assortment[title as keyof typeof assortment]
    : undefined;

export default function Art({
  category,
  title,
  angle = 0,
  decorative = false,
}: {
  category: string;
  title?: string;
  angle?: number;
  decorative?: boolean;
}) {
  if (!categories.includes(category)) return null;
  const itemArt = title ? productArt(title) : undefined;
  const image = itemArt || category;
  return (
    <img
      className="product"
      width="760"
      height="590"
      alt={
        decorative
          ? ""
          : (title ?? category) +
            (itemArt && angle ? " alternate angle" : " studio render")
      }
      src={"/" + image + (itemArt && angle ? "-detail" : "") + ".webp"}
    />
  );
}
