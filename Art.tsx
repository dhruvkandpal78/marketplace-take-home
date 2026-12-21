const types = ["Audio", "Cameras", "Computing", "Power"];
export default function Art({ category }: { category: string }) {
  if (!types.includes(category)) return null;
  return (
    <img
      className="product"
      width="760"
      height="590"
      alt={category + " studio render"}
      src={"/" + category + ".png"}
    />
  );
}
