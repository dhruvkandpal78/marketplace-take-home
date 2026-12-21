import { useState } from "react";
import Art, { productArt } from "./Art";

export default function ProductGallery({
  item,
}: {
  item: { title: string; category: string };
}) {
  const [angle, setAngle] = useState(0);
  const hasGallery = Boolean(productArt(item.title));
  return (
    <>
      <div className="gallery-frame" key={angle}>
        <Art category={item.category} title={item.title} angle={angle} />
      </div>
      {hasGallery && (
        <div
          className="gallery-thumbs"
          role="group"
          aria-label="Product images"
        >
          {[0, 1].map((index) => (
            <button
              type="button"
              key={index}
              aria-pressed={index === angle}
              aria-label={
                index === 0 ? "Show studio view" : "Show alternate angle"
              }
              onClick={() => setAngle(index)}
            >
              <Art
                category={item.category}
                title={item.title}
                angle={index}
                decorative
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
