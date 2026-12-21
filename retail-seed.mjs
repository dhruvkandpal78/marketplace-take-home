const inventory = [
  [
    "Canvas utility overshirt",
    "Apparel",
    "Folded tobacco-brown canvas overshirt with a chest pocket.",
    { size: "M", material: "Cotton canvas", color: "Tobacco" },
    "fixed",
    340000,
    4,
  ],
  [
    "Forest task lamp",
    "Home",
    "Powder-coated metal desk lamp with a round shade and compact base.",
    { material: "Steel", color: "Forest green", connector: "USB-C", watts: 8 },
    "auction",
    260000,
    1,
  ],
  [
    "Midnight cabin carry-on",
    "Travel",
    "Ribbed hard-shell cabin case with a retractable handle.",
    {
      capacity: "36 L",
      dimensions: "54 × 36 × 22 cm",
      material: "Polycarbonate",
    },
    "fixed",
    640000,
    3,
  ],
  [
    "Cast-iron training kettlebell",
    "Fitness",
    "One-piece cast-iron kettlebell with a wide handle and flat base.",
    { weight: "16 kg", material: "Cast iron" },
    "auction",
    210000,
    1,
  ],
];

const secondAssortment = [
  [
    "Indigo straight-leg trousers",
    "Trousers",
    "Straight-leg indigo cotton twill trousers with a structured waistband.",
    { size: "32", fabric: "Cotton twill" },
    "fixed",
    280000,
    6,
    true,
  ],
  [
    "Clay canvas low-tops",
    "Shoes",
    "Pair of clay canvas lace-ups with rubber soles.",
    { size: "UK 8", upper: "Canvas", sole: "Rubber" },
    "fixed",
    310000,
    4,
    true,
  ],
  [
    "Tobacco canvas work tote",
    "Bags",
    "Work tote with top handles and a broad exterior pocket.",
    { material: "Canvas", capacity: "14 L" },
    "auction",
    180000,
    1,
  ],
  [
    "Smoke round-frame sunglasses",
    "Eyewear",
    "Round smoke-tint sunglasses with charcoal frames.",
    { frame: "Acetate", lens: "Smoke tint" },
    "fixed",
    170000,
    3,
    true,
  ],
  [
    "Midnight dual-camera smartphone",
    "Smartphones",
    "Midnight handset with two rear cameras and a USB-C port.",
    { storage: "128 GB", screen: "6.4 in", connector: "USB-C" },
    "fixed",
    1850000,
    2,
    true,
  ],
  [
    "Forest compact smartphone",
    "Smartphones",
    "Compact forest-green handset with three rear camera modules.",
    { storage: "256 GB", screen: "5.9 in", connector: "USB-C" },
    "auction",
    1700000,
    1,
  ],
];

const variantInventory = [
  [
    "Sand canvas utility overshirt",
    "Apparel",
    "Sand cotton canvas overshirt with a chest pocket.",
    { size: "M", material: "Cotton canvas", color: "Sand" },
    "fixed",
    340000,
    3,
  ],
  [
    "Navy canvas low-tops",
    "Shoes",
    "Navy canvas lace-ups with rubber soles.",
    { size: "UK 8", upper: "Canvas", sole: "Rubber", color: "Navy" },
    "fixed",
    310000,
    4,
  ],
  [
    "Amber round-frame sunglasses",
    "Eyewear",
    "Round amber acetate frames with smoke-tinted lenses.",
    {
      frame: "Acetate",
      frameShape: "Round",
      lens: "Smoke tint",
      color: "Amber",
      fit: "Adult, one size",
      lensWidth: 49,
      bridgeWidth: 20,
      templeLength: 140,
    },
    "fixed",
    170000,
    3,
  ],
  [
    "Silver dual-camera smartphone",
    "Smartphones",
    "Silver handset with two rear cameras and a USB-C port.",
    {
      storage: "128 GB",
      screen: "6.4 in",
      connector: "USB-C",
      color: "Silver",
    },
    "fixed",
    1850000,
    2,
  ],
];

const retailFacts = [
  ["Clay canvas low-tops", "Shoes", { color: "Clay" }],
  ["Midnight dual-camera smartphone", "Smartphones", { color: "Midnight" }],
  ["Forest compact smartphone", "Smartphones", { color: "Forest green" }],

  [
    "Smoke round-frame sunglasses",
    "Eyewear",
    {
      color: "Charcoal",
      frameShape: "Round",
      fit: "Adult, one size",
      lensWidth: 49,
      bridgeWidth: 20,
      templeLength: 140,
    },
  ],
  [
    "Tobacco canvas work tote",
    "Bags",
    { color: "Tobacco", dimensions: "38 × 30 × 13 cm" },
  ],
  [
    "Forest task lamp",
    "Home",
    {
      lampType: "LED task lamp",
      lightAppearance: "Warm white",
      colorModes: "One fixed white-light mode",
      temperatureKelvin: 3000,
    },
  ],
];

export async function seedRetailFacts(client, seller) {
  const marker = await client.query(
    "insert into demo_upgrades(key) values ('retail-facts-v2') on conflict do nothing returning key",
  );
  if (!marker.rowCount) return;
  for (const [title, category, facts] of retailFacts) {
    await client.query(
      `update items set specs = $1::jsonb || specs, version=version+1
       where title=$2 and category=$3 and owner=$4 and tags like 'retail demo%' and ($1::jsonb || specs) <> specs`,
      [facts, title, category, seller],
    );
  }
}

export async function seedRetail(client) {
  const seller = (
    await client.query("select id from users where email=$1 and role='admin'", [
      "studio@demo.test",
    ])
  ).rows[0];
  if (!seller) return;
  for (const [key, products] of [
    ["retail-catalogue-v1", inventory],
    ["retail-catalogue-v2", secondAssortment],
    ["retail-catalogue-v3", variantInventory],
  ]) {
    const marker = await client.query(
      "insert into demo_upgrades(key) values ($1) on conflict do nothing returning key",
      [key],
    );
    if (!marker.rowCount) continue;
    for (const [
      title,
      category,
      description,
      specs,
      kind,
      amount,
      stock,
      deal,
    ] of products) {
      await client.query(
        `insert into items(owner,title,description,category,tags,specs,kind,price,stock,starts,ends,floor,step,reserve)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,now()-interval '1 minute',now()+interval '24 hours',$10,500,0)`,
        [
          seller.id,
          title,
          description,
          category,
          deal ? "retail demo, demo-deal" : "retail demo",
          specs,
          kind,
          kind === "fixed" ? amount : null,
          stock,
          amount,
        ],
      );
    }
  }
  await seedRetailFacts(client, seller.id);
}
