# Storefront artwork

The product images are bundled in public/. Relay uses original studio renders. The retail category PNGs were rendered with Blender from tools/render-retail.py. The older gear PNGs use the original Relay studio models. The hero uses original AI-generated brand-free editorial artwork made for Relay. Each file is stored locally and served by the application. The four legacy gear categories share their respective studio render across their synthetic model variants.


The second retail pass refines materials, studio lighting, edges and details on the phone, frames, apparel and shoe models. Variant pairs share the corresponding model geometry and differ by listed material color. Their front and alternate views are rendered separately. These are synthetic visualizations produced in Blender. No stock photo or third-party logo is bundled.

The product detail gallery serves each angle and each color from discrete checked-in assets. The variant inventory migration uses a separate marker and preserves the earlier seeded IDs, orders and bids.

## Assessment asset refresh

Apparel, sand apparel, indigo trousers, clay and navy canvas shoes, and the forest-green task lamp have original Blender front and detail renders. The models emphasize real silhouettes, seams, laces, powder coating, and softer grounded shadows. They are synthetic depictions of fictional listings, not verified photographs. The live catalogue serves optimized local WebP files; the optional renderer is in `tools/render-studio-refresh.py`. Visuals never establish specifications, stock, or compatibility.
