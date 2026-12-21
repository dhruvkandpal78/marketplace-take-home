import { useEffect, useRef, useState, type MouseEvent } from "react";

type Category = "Audio" | "Cameras" | "Power" | "Computing";
type Spot = {
  category: Category;
  label: string;
  listingId: number;
  x: number;
  y: number;
};
type Campaign = {
  art: string;
  width: number;
  height: number;
  alt: string;
  spots: Spot[];
};
export const campaign: Campaign = {
  art: "/relay-hero.webp",
  width: 1448,
  height: 1086,
  alt: "Studio collection with headphones, camera, keyboard and compact charger",
  spots: [
    { label: "Headphones", category: "Audio", listingId: 26, x: 25, y: 24 },
    { label: "Camera", category: "Cameras", listingId: 27, x: 81, y: 30 },
    { label: "Charger", category: "Power", listingId: 25, x: 18, y: 53 },
    { label: "Keyboard", category: "Computing", listingId: 28, x: 82, y: 63 },
  ],
};
type Stock = {
  id: number;
  category: string;
  title: string;
  stock: number;
  outcome: string | null;
  kind: string;
  ends: string;
  starts: string;
};
export default function CampaignPhoto({
  rows,
  now,
  online,
  open,
}: {
  rows: Stock[];
  now: number;
  online: boolean;
  open: (id: number) => void;
}) {
  const [zoom, setZoom] = useState<Spot | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  const live = campaign.spots.flatMap((spot) => {
    const row = rows.find(
      (x) => x.id === spot.listingId && x.category === spot.category,
    );
    return online &&
      row &&
      row.stock > 0 &&
      !row.outcome &&
      (row.kind === "fixed" ||
        (Date.parse(row.starts) <= now && now < Date.parse(row.ends)))
      ? [{ spot, title: row.title }]
      : [];
  });
  function follow(e: MouseEvent<HTMLAnchorElement>, spot: Spot) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (timer.current !== null) return;
    const enter = () => open(spot.listingId);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return enter();
    setZoom(spot);
    timer.current = window.setTimeout(enter, 195);
  }
  return (
    <div className="campaign">
      <div className="photo">
        <img
          src={campaign.art}
          width={campaign.width}
          height={campaign.height}
          alt={campaign.alt}
          style={
            zoom
              ? {
                  transformOrigin: zoom.x + "% " + zoom.y + "%",
                  transform: "scale(1.1)",
                }
              : undefined
          }
        />
        {live.map(({ spot, title }) => (
          <a
            key={spot.category}
            className="spot"
            style={{ left: spot.x + "%", top: spot.y + "%" }}
            href={"#item-" + spot.listingId}
            aria-label={"View " + title}
            title={title}
            onClick={(e) => follow(e, spot)}
          >
            <span aria-hidden>+</span>
          </a>
        ))}
      </div>
      {live.length > 0 && (
        <div className="pictured">
          <b>In this photo</b>
          {live.map(({ spot, title }) => (
            <a
              key={spot.category}
              href={"#item-" + spot.listingId}
              aria-label={spot.label + " — " + title}
              onClick={(e) => follow(e, spot)}
            >
              {spot.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
