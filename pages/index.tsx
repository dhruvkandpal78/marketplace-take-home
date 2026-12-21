import variants from "../lib/variants.json";
import { formatSpec, specLabel } from "../lib/shop-evidence.mjs";
import RelayFooter from "../RelayFooter";
import MyBids, { type BidSummary } from "../MyBids";
import CartDrawer, { CartLines, cartTotal, type CartLine } from "../CartDrawer";
import ProductGallery from "../ProductGallery";
import Support from "../Support";
import categories from "../lib/categories.json";
import CampaignPhoto, { campaign } from "../Campaign";
import AskRelay from "../AskRelay";
import { useState, useEffect, useRef } from "react";
import Head from "next/head";
import Art from "../Art";
import Editor from "../Editor";
import SellerInventory from "../SellerInventory";
type Listing = {
  id: number;
  title: string;
  description: string;
  category: string;
  tags: string;
  specs: Record<string, string | number>;
  kind: "auction" | "fixed" | "hybrid";
  starts: string;
  ends: string;
  stock: number;
  price: number | null;
  high: number | null;
  floor: number;
  step: number;
  version: number;
  outcome: string | null;
};
type Order = {
  category?: string;
  listing_color?: string;
  id: number;
  title: string;
  amount: number;
  paid: boolean;
  won: boolean;
};
type Bid = { alias: string; amount_minor: number; placed: string };
const money = (n) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const price = (r) => (r.kind === "fixed" ? r.price : (r.high ?? r.floor));
const end = (r) => Date.parse(r.ends);
const loadSellerInventory = () => api("seller-inventory");
function timing(r, now) {
  if (r.outcome) return r.outcome;
  if (r.kind === "fixed") return r.stock ? r.stock + " left" : "Sold out";
  const start = Date.parse(r.starts) > now;
  const t = Math.ceil(((start ? Date.parse(r.starts) : end(r)) - now) / 1000);
  if (t <= 0) return "Closing…";
  return (
    (start ? "Starts in " : "") +
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":")
  );
}
function ListingFacts({ listing, now }: { listing: Listing; now: number }) {
  const fixed = listing.kind === "fixed";
  const scheduled =
    !listing.outcome && !fixed && Date.parse(listing.starts) > now;
  const state =
    fixed && !listing.outcome && listing.stock
      ? "Available · " + timing(listing, now)
      : timing(listing, now).replace(/^Starts in /, "");

  return (
    <div className="relay-listing-facts">
      <div>
        <span className="relay-fact-label">
          {fixed ? "Price" : listing.high ? "High bid" : "Starting bid"}
        </span>
        <strong>{money(price(listing))}</strong>
      </div>
      <div>
        <span className="relay-fact-label">
          {listing.outcome
            ? "Result"
            : fixed
              ? "Stock"
              : scheduled
                ? "Starts in"
                : "Time left"}
        </span>
        <span className="relay-listing-status">{state}</span>
      </div>
    </div>
  );
}
async function api(route, data = {}) {
  const key = route === "bid" ? crypto.randomUUID() : undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    let json: any;
    try {
      response = await fetch("/api/" + route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        body: JSON.stringify(data),
        signal: key ? AbortSignal.timeout(10000) : undefined,
      });
      json = await response.json();
    } catch (error) {
      if (key && attempt === 0) continue;
      throw error;
    }
    if (key && attempt === 0 && response.status >= 500) continue;
    if (!response.ok) throw Error(json.error);
    return json;
  }
}
export default function Home() {
  const [rows, list] = useState<Listing[]>([]),
    [now, tick] = useState(0),
    [online, live] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [user, login] = useState<any>({}),
    [tab, page] = useState("Market"),
    [id, select] = useState(0);
  const [q, search] = useState(""),
    [cat, filter] = useState("All categories"),
    [sort, order] = useState("Newest");
  const [cart, fill] = useState<CartLine[]>([]),
    [orders, load] = useState<Order[]>([]),
    [history, record] = useState<Bid[]>([]);
  const [message, say] = useState(""),
    [pending, wait] = useState(false),
    [edit, open] = useState<any>({});
  const [amount, set] = useState("");
  const clock = useRef({ at: 0, base: 0 });
  useEffect(() => {
    api("me")
      .then(login)
      .catch(() => say("Reconnect to sign in"))
      .finally(() => setSessionReady(true));
    const feed = new EventSource("/api/events");
    const update = (d) => {
      if (!d || Date.parse(d.now) <= clock.current.base) return;
      clock.current = { base: Date.parse(d.now), at: performance.now() };
      tick(clock.current.base);
      live(true);
      list(d.rows);
    };
    feed.onmessage = (e) => update(JSON.parse(e.data));
    const refresh = () => {
      if (!clock.current.base || performance.now() - clock.current.at > 900)
        fetch("/api/snapshot")
          .then((r) => r.json())
          .then(update)
          .catch(() => live(false));
    };
    refresh();
    const fallback = setInterval(refresh, 600);
    feed.onerror = () => live(false);
    const timer = setInterval(() => {
      const { base, at } = clock.current;
      const delta = performance.now() - at;
      if (base) tick(base + delta);
      if (delta > 3000) live(false);
    }, 250);
    return () => {
      clearInterval(timer);
      clearInterval(fallback);
      feed.close();
    };
  }, []);
  useEffect(() => {
    function deepLink() {
      const target = location.hash.match(/^#item-(\d+)$/);
      if (!target) return;
      const item = Number(target[1]);
      if (rows.some((x) => x.id === item)) go("Listing", item);
      window.history.replaceState(
        null,
        "",
        location.pathname + location.search,
      );
    }
    if (rows.length) deepLink();
    window.addEventListener("hashchange", deepLink);
    return () => window.removeEventListener("hashchange", deepLink);
  }, [rows]);
  useEffect(() => {
    if (!sessionReady) return;
    function enterSeller() {
      if (location.hash !== "#seller") return;
      open({});
      go(user.role === "admin" ? "Sell" : "Seller sign-in");
      window.history.replaceState(
        null,
        "",
        location.pathname + location.search,
      );
    }
    enterSeller();
    window.addEventListener("hashchange", enterSeller);
    return () => window.removeEventListener("hashchange", enterSeller);
  }, [sessionReady, user.role]);
  const r = rows.find((x) => x.id === id);
  const buyer = user.role === "buyer",
    admin = user.role === "admin";
  const [sellerRevision, setSellerRevision] = useState(0);
  const [myBids, setMyBids] = useState<BidSummary[]>([]);
  const [bidsLoading, setBidsLoading] = useState(true);
  const [bidsError, setBidsError] = useState("");
  useEffect(() => {
    if (tab !== "My Bids" || !buyer) return;
    let active = true;
    let pendingRefresh = false;
    setMyBids([]);
    setBidsError("");
    setBidsLoading(true);
    const refresh = async () => {
      if (pendingRefresh) return;
      pendingRefresh = true;
      try {
        const data = await api("my-bids");
        if (active) {
          setMyBids(data);
          setBidsError("");
        }
      } catch {
        if (active)
          setBidsError("Your bids couldn’t load. Try again in a moment.");
      } finally {
        if (active) setBidsLoading(false);
        pendingRefresh = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tab, buyer, user.email]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    api("history", { id })
      .then((data) => {
        if (active) record(data);
      })
      .catch(() => say("History unavailable"));
    return () => {
      active = false;
    };
  }, [id, r?.version]);
  async function run(route, data, done) {
    if (pending) return;
    wait(true);
    say("");
    try {
      await done(await api(route, data));
    } catch (e: any) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  function go(t = "Market", item = 0) {
    select(item);
    page(t);
    say("");
    set("");
    record([]);
    window.scrollTo(0, 0);
    if (t === "Orders" || t === "My wins")
      api("orders")
        .then(load)
        .catch((e) => say(e.message));
  }
  const [accountIntent, setAccountIntent] = useState<{
    tab: string;
    item: number;
  }>();
  function account() {
    setAccountIntent({ tab, item: id });
    go("Sign in");
  }
  function signed(u) {
    login(u);
    fill([]);
    load([]);
    setAccountIntent(undefined);
    if (u.email && accountIntent) go(accountIntent.tab, accountIntent.item);
    else go();
  }
  const matches = (item: Listing, query: string) =>
    [item.title, item.tags, item.description, item.category]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase());
  const auctionLive = (item: Listing) =>
    item.kind !== "fixed" &&
    !item.outcome &&
    item.stock > 0 &&
    Date.parse(item.starts) <= now &&
    now < end(item);
  const deal = (item: Listing) =>
    item.kind === "fixed" &&
    item.stock > 0 &&
    item.tags.split(",").some((tag) => tag.trim() === "demo-deal");
  const visible = rows
    .filter(
      (item) =>
        (tab !== "Live Auctions" || auctionLive(item)) &&
        (tab !== "Deals" || deal(item)) &&
        (cat === "All categories" || item.category === cat) &&
        matches(item, q),
    )
    .sort((a, b) => {
      const deadline = (x) =>
        x.kind === "fixed" || x.outcome || end(x) <= now ? Infinity : end(x);
      return (
        (sort === "Price ↑"
          ? price(a) - price(b)
          : sort === "Price ↓"
            ? price(b) - price(a)
            : sort === "Ending soon"
              ? deadline(a) - deadline(b)
              : 0) || b.id - a.id
      );
    });
  const active =
    r &&
    online &&
    !r.outcome &&
    r.stock > 0 &&
    (r.kind === "fixed" || (Date.parse(r.starts) <= now && end(r) > now));
  const minimum = r && (r.high ? r.high + r.step : r.floor);
  const shelf = useRef<HTMLDivElement>(null);
  function slide(direction: number) {
    const el = shelf.current;
    if (el)
      el.scrollBy({
        left: direction * (el.firstElementChild?.clientWidth + 16 || 250),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  function browse(category: string, sortBy: string) {
    filter(category);
    search("");
    order(sortBy);
    if (tab !== "Market") go();
    requestAnimationFrame(() =>
      document.getElementById("catalogue")?.scrollIntoView(),
    );
  }
  const heroIds = new Set(campaign.spots.map((spot) => spot.listingId));
  const candidates = rows.filter(
    (item) =>
      !heroIds.has(item.id) &&
      item.stock > 0 &&
      !item.outcome &&
      (item.kind === "fixed" ||
        (Date.parse(item.starts) <= now && now < end(item))),
  );
  const picks: Listing[] = [];
  const variantInfo = (title: string) =>
    Object.hasOwn(variants, title)
      ? variants[title as keyof typeof variants]
      : undefined;
  const groupTitle = (title: string) =>
    (variantInfo(title)?.family ?? title)
      .toLowerCase()
      .replace(/\s+(air|mini|pro|lite|go|plus|max|one)$/, "");
  const categoryFamilies = new Map(
    categories.map((name) => [name, new Set<string>()]),
  );
  // Count available product families, not repeated demo models or color listings.
  for (const item of rows) {
    if (
      item.stock > 0 &&
      !item.outcome &&
      (item.kind === "fixed" || end(item) > now)
    ) {
      categoryFamilies.get(item.category)?.add(groupTitle(item.title));
    }
  }
  const rankedCategories = categories
    .map((name) => ({
      name,
      count: categoryFamilies.get(name)?.size ?? 0,
    }))
    .sort((a, b) => b.count - a.count);
  const heroFamilies = new Set(
    rows
      .filter((item) => heroIds.has(item.id))
      .map((item) => groupTitle(item.title)),
  );
  const pickedTitles = new Set<string>();
  const featuredCategories = [
    "Smartphones",
    "Shoes",
    "Bags",
    "Eyewear",
    "Trousers",
    "Apparel",
    "Home",
    "Travel",
    "Fitness",
    "Audio",
    "Cameras",
    "Power",
    "Computing",
  ];
  const choose = (item: Listing) => {
    picks.push(item);
    pickedTitles.add(groupTitle(item.title));
  };
  const lead = [
    ["Smartphones", true],
    ["Bags", false],
    ["Shoes", true],
    ["Fitness", false],
  ] as const;
  for (const [category, fixed] of lead) {
    const item = candidates.find(
      (item) => item.category === category && (item.kind === "fixed") === fixed,
    );
    if (item) choose(item);
  }
  for (const category of featuredCategories) {
    if (picks.length === 8) break;
    if (picks.some((item) => item.category === category)) continue;
    const item = candidates.find(
      (item) =>
        item.category === category && !pickedTitles.has(groupTitle(item.title)),
    );
    if (item) choose(item);
  }
  for (const item of [
    ...candidates.filter((item) => !heroFamilies.has(groupTitle(item.title))),
    ...candidates.filter((item) => heroFamilies.has(groupTitle(item.title))),
  ]) {
    if (picks.length === 8) break;
    if (!pickedTitles.has(groupTitle(item.title))) choose(item);
  }
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<number[]>([]);
  const total = cartTotal(cart);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  function changeQuantity(id: number, quantity: number) {
    fill((lines) =>
      quantity
        ? lines.map((line) => (line.id === id ? { ...line, quantity } : line))
        : lines.filter((line) => line.id !== id),
    );
  }
  const [quickQuery, setQuickQuery] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const results = quickQuery.trim()
    ? rows.filter((item) => matches(item, quickQuery.trim())).slice(0, 5)
    : [];
  function shopPage(target: string) {
    filter("All categories");
    search("");
    order(target === "Live Auctions" ? "Ending soon" : "Newest");
    go(target);
  }
  function closeDisclosure(event: React.KeyboardEvent<HTMLDetailsElement>) {
    if (event.key === "Escape") {
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }
  const isBrowse = ["Market", "Live Auctions", "Deals"].includes(tab);
  return (
    <>
      <Head>
        <title>Relay · Gear market</title>
      </Head>
      <header>
        <button className="logo" onClick={() => go()}>
          Relay
        </button>
        <div className="shop-header">
          <details onKeyDown={closeDisclosure}>
            <summary>Shop categories</summary>
            <div className="header-popover category-grid">
              {categories.map((category) => (
                <button
                  key={category}
                  onClick={(event) => {
                    event.currentTarget.closest("details")!.open = false;
                    browse(category, "Newest");
                  }}
                >
                  <Art category={category} />
                  <span>{category}</span>
                </button>
              ))}
            </div>
          </details>
          <button
            className="shop-nav-link relay-control relay-quiet"
            onClick={() => shopPage("Live Auctions")}
          >
            Live Auctions
          </button>
          <button
            className="shop-nav-link relay-control relay-quiet"
            onClick={() => shopPage("Deals")}
          >
            Deals
          </button>
          <div
            className="quick-search"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setQuickOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.querySelector("input")?.focus();
                setQuickOpen(false);
              }
            }}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                filter("All categories");
                search(quickQuery.trim());
                setQuickOpen(false);
                go();
                requestAnimationFrame(() =>
                  document.getElementById("catalogue")?.scrollIntoView(),
                );
              }}
            >
              <input
                aria-label="Quick product search"
                placeholder="Quick search"
                value={quickQuery}
                onFocus={() => setQuickOpen(true)}
                onChange={(event) => {
                  setQuickQuery(event.target.value);
                  setQuickOpen(true);
                }}
              />
            </form>
            {quickOpen && quickQuery.trim() && (
              <div
                className="header-popover quick-results"
                aria-label="Quick results"
              >
                {results.length ? (
                  results.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setQuickOpen(false);
                        setQuickQuery("");
                        go("Listing", item.id);
                      }}
                    >
                      {item.title}
                    </button>
                  ))
                ) : (
                  <p>No matches. Try a product name or category.</p>
                )}
              </div>
            )}
          </div>
          {buyer && (
            <button
              className="cart-trigger relay-control relay-secondary"
              onClick={() => setCartOpen(true)}
            >
              Cart ·{" "}
              <span className="cart-count" key={cartCount}>
                {cartCount}
              </span>
            </button>
          )}
        </div>
        <nav>
          {!admin && (
            <a className="market-seller-link" href="/sell">
              Sell on Relay
            </a>
          )}
          {[
            "Market",
            ...(buyer ? ["My Bids", "Orders"] : admin ? ["Sell"] : []),
          ].map((t) => (
            <button
              key={t}
              className={
                "relay-control relay-quiet" +
                (tab === t || (t === "My Bids" && tab === "My wins")
                  ? " on"
                  : "")
              }
              onClick={() => {
                open({});
                go(t);
              }}
            >
              {t}
              {t === "Cart" ? " · " + cart.length : ""}
            </button>
          ))}
          <button
            className="relay-control relay-secondary"
            onClick={() => (user.email ? run("logout", {}, signed) : account())}
          >
            {user.email ? user.email.split("@")[0] + " · Sign out" : "Account"}
          </button>
        </nav>
      </header>
      <main>
        {tab !== "Market" && (
          <button
            className="back relay-control relay-quiet"
            onClick={() => go()}
          >
            ← Market
          </button>
        )}
        {(pending || message || !online) && (
          <aside role="status">
            {pending ? "Working…" : message || "Connecting to live market…"}
          </aside>
        )}
        {isBrowse && (
          <>
            {tab === "Market" ? (
              <>
                <div className="intro">
                  <div className="pitch">
                    <small>Relay gear market</small>
                    <h1>
                      Find your <br />
                      next setup.
                    </h1>
                    <p>
                      Explore cameras, audio and desk essentials. Bid in a live
                      auction or buy at a fixed price.
                    </p>
                    <div className="actions">
                      <button
                        className="relay-control relay-primary"
                        onClick={() => browse("All categories", "Newest")}
                      >
                        Shop all gear <span aria-hidden>→</span>
                      </button>
                      <button
                        className="relay-control relay-secondary"
                        onClick={() => browse("All categories", "Ending soon")}
                      >
                        Ending soon
                      </button>
                    </div>
                  </div>
                  <CampaignPhoto
                    online={online}
                    rows={rows}
                    now={now}
                    open={(item) => go("Listing", item)}
                  />
                </div>
                <section
                  className="category-shop"
                  aria-labelledby="shop-category"
                >
                  <h2 id="shop-category">Shop by category</h2>
                  <div className="category-grid">
                    {rankedCategories.map(({ name, count }, index) => (
                      <button
                        key={name}
                        className={
                          index === 0
                            ? "category-lead"
                            : index < 3
                              ? "category-wide"
                              : undefined
                        }
                        onClick={() => browse(name, "Newest")}
                      >
                        <Art category={name} decorative />
                        <div className="category-caption">
                          <span>{name}</span>
                          {online && (
                            <small>
                              {count} {count === 1 ? "product" : "products"}
                            </small>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="row heading">
                  <h2>Explore the collection</h2>
                  <div className="arrows">
                    <button
                      className="relay-control relay-quiet relay-icon"
                      aria-label="Previous products"
                      onClick={() => slide(-1)}
                    >
                      ←
                    </button>
                    <button
                      className="relay-control relay-quiet relay-icon"
                      aria-label="Next products"
                      onClick={() => slide(1)}
                    >
                      →
                    </button>
                  </div>
                </div>
                <div
                  className="shelf"
                  ref={shelf}
                  role="region"
                  aria-label="Featured gear"
                  tabIndex={0}
                >
                  {picks.map((x) => (
                    <button
                      key={x.id}
                      className="pick"
                      data-listing-id={x.id}
                      data-kind={x.kind}
                      onClick={() => go("Listing", x.id)}
                    >
                      <Art category={x.category} title={x.title} />
                      <div className="relay-listing-copy">
                        <small>{x.category}</small>
                        <h3>{x.title}</h3>
                        <ListingFacts listing={x} now={now} />
                      </div>
                      <i className="relay-card-arrow" aria-hidden>
                        →
                      </i>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="collection-intro">
                <h1>{tab}</h1>
                <p>
                  {tab === "Deals"
                    ? "Selected fixed-price demo offers at the listed prices."
                    : "Browse live lots and open a listing to place a bid."}
                </p>
                {tab === "Live Auctions" && !user.email && (
                  <button
                    className="relay-control relay-primary"
                    onClick={account}
                  >
                    Sign in to bid
                  </button>
                )}
                {tab === "Live Auctions" && buyer && (
                  <button
                    className="relay-control relay-secondary"
                    onClick={() => go("My Bids")}
                  >
                    My Bids
                  </button>
                )}
              </div>
            )}
            <div id="catalogue" className="row heading">
              <h2>
                {tab === "Market"
                  ? "All gear"
                  : tab === "Deals"
                    ? "Eligible listings"
                    : "Active lots"}
              </h2>
              <small>
                {online ? "Live" : "Connecting"} · {visible.length} listings
              </small>
            </div>
            <div className="cats">
              {["All categories", ...categories].map((c) => (
                <button
                  key={c}
                  aria-pressed={cat === c}
                  onClick={() => filter(c)}
                >
                  {c === "All categories" ? "All" : c}
                </button>
              ))}
            </div>

            <div className="tools">
              <input
                aria-label="Search"
                placeholder="Search gear or tags"
                type="search"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Category"
                value={cat}
                onChange={(e) => filter(e.target.value)}
              >
                {["All categories", ...categories].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <select
                aria-label="Sort"
                value={sort}
                onChange={(e) => order(e.target.value)}
              >
                {["Newest", "Ending soon", "Price ↑", "Price ↓"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
            <div className="grid">
              {visible.map((x) => (
                <button
                  className="card relay-listing-card"
                  key={x.id}
                  onClick={() => go("Listing", x.id)}
                >
                  <Art category={x.category} title={x.title} />
                  <div className="meta relay-listing-copy">
                    <small>
                      {x.kind === "hybrid"
                        ? "Auction + Buy Now"
                        : x.kind === "fixed"
                          ? "Fixed price"
                          : "Auction"}
                    </small>
                    <h3>{x.title}</h3>
                    <ListingFacts listing={x} now={now} />
                  </div>
                </button>
              ))}
            </div>
            {!visible.length && online && (
              <p>
                {tab === "Live Auctions"
                  ? "No active lots match. Clear the filters or browse all gear."
                  : tab === "Deals"
                    ? "No eligible deals match. Clear the filters or browse all gear."
                    : "No matches. Try a different search or category."}
              </p>
            )}
          </>
        )}
        {["Sign in", "Seller sign-in", "Create account"].includes(tab) && (
          <section className="account-form">
            <h2>
              {tab === "Seller sign-in"
                ? "Seller sign-in"
                : tab === "Create account"
                  ? "Create account"
                  : "Sign in"}
            </h2>
            {tab === "Seller sign-in" && (
              <p>
                Use an existing seller account to open the listing workspace.
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  tab === "Create account" ? "signup" : "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                  tab === "Seller sign-in"
                    ? (account) => {
                        login(account);
                        fill([]);
                        load([]);
                        if (account.role === "admin") {
                          open({});
                          go("Sell");
                        } else {
                          go();
                          say(
                            "Signed in as a buyer. The seller workspace requires a seller account.",
                          );
                        }
                      }
                    : signed,
                );
              }}
            >
              <label>
                Email
                <input
                  required
                  name="email"
                  type="email"
                  autoComplete="email"
                />
              </label>
              <label>
                Password
                <input
                  required
                  minLength={8}
                  name="password"
                  type="password"
                  autoComplete={
                    tab === "Create account"
                      ? "new-password"
                      : "current-password"
                  }
                />
              </label>
              <button className="relay-control relay-primary" type="submit">
                {tab === "Create account" ? "Create buyer account" : "Sign in"}
              </button>
            </form>
            {tab === "Sign in" && (
              <button
                className="relay-control relay-secondary"
                onClick={() => go("Create account")}
              >
                Create a buyer account
              </button>
            )}
            {tab === "Create account" && (
              <button
                className="relay-control relay-secondary"
                onClick={() => go("Sign in")}
              >
                Back to sign in
              </button>
            )}
          </section>
        )}
        {tab === "Sell" && admin && (
          <div className="seller-studio">
            <Editor
              key={edit.id ?? "new"}
              initial={edit}
              run={run}
              pending={pending}
              done={() => {
                setSellerRevision((n) => n + 1);
                go();
                say("Listing saved");
              }}
            />
            <SellerInventory
              load={loadSellerInventory}
              revision={sellerRevision}
              edit={(id) =>
                run("edit", { id }, (data) => {
                  open(data);
                  window.scrollTo(0, 0);
                })
              }
            />
          </div>
        )}
        {tab === "Listing" && r && (
          <div className="detail">
            <div>
              <ProductGallery key={r.id} item={r} />
              {r.kind === "fixed" && variantInfo(r.title) && (
                <fieldset className="color-variants">
                  <legend>Color options</legend>
                  {rows
                    .filter(
                      (item) =>
                        item.kind === "fixed" &&
                        variantInfo(item.title)?.family ===
                          variantInfo(r.title)?.family &&
                        item.specs.color === variantInfo(item.title)?.color,
                    )
                    .sort((a, b) => a.id - b.id)
                    .map((item) => {
                      const variant = variantInfo(item.title)!;
                      return (
                        <button
                          type="button"
                          className="outline"
                          key={item.id}
                          aria-pressed={item.id === r.id}
                          onClick={() => go("Listing", item.id)}
                        >
                          <span
                            aria-hidden
                            style={{ backgroundColor: variant.swatch }}
                          />
                          {variant.color}
                          <small>
                            {item.stock > 0 ? "In stock" : "Sold out"}
                          </small>
                        </button>
                      );
                    })}
                </fieldset>
              )}

              <h3>Product details</h3>
              <p>{r.description}</p>
              {Object.entries(r.specs).map(([k, v]) => (
                <div className="line" key={k}>
                  {specLabel(k)}
                  <b>{formatSpec(k, v)}</b>
                </div>
              ))}
              <p>{r.tags}</p>
            </div>
            <section>
              <small>
                {r.category} / {r.kind} · #{r.id}
              </small>
              <h2>{r.title}</h2>
              <div className="line quote">
                <div>
                  <span>
                    {r.kind === "fixed"
                      ? "Price"
                      : r.high
                        ? "Current bid"
                        : "Opening bid"}
                  </span>
                  <strong>
                    {money(price(r))}{" "}
                    {r.high ? "high bid" : r.kind !== "fixed" ? "start" : ""}
                  </strong>
                </div>
                <div>
                  <span>
                    {r.outcome
                      ? "Result"
                      : r.kind === "fixed"
                        ? "Availability"
                        : "Time left"}
                  </span>
                  <time>{timing(r, now)}</time>
                </div>
              </div>
              {!user.email && (
                <button onClick={account}>Sign in to participate</button>
              )}
              {admin && (
                <button
                  onClick={() =>
                    run("edit", { id }, (data) => {
                      open(data);
                      go("Sell");
                    })
                  }
                >
                  Edit listing
                </button>
              )}
              {buyer && active && r.kind !== "fixed" && (
                <>
                  <label>
                    Bid in ₹ · minimum {money(minimum)} · step {money(r.step)}
                    <input
                      type="number"
                      step=".01"
                      value={amount}
                      placeholder={String(minimum / 100)}
                      onChange={(e) => set(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={pending || !amount}
                    onClick={() =>
                      run(
                        "bid",
                        { id, amount: Math.round(+amount * 100) },
                        () => {
                          say("Bid accepted");
                          set("");
                        },
                      )
                    }
                  >
                    Place bid
                  </button>
                </>
              )}
              {buyer && active && r.price && !r.high && (
                <button
                  className="add-to-cart"
                  disabled={cart.some((c) => c.id === id)}
                  onClick={() => {
                    fill([...cart, { ...r, quantity: 1 }]);
                    say(r.title + " added to cart.");
                  }}
                >
                  {r.kind === "fixed" ? "Add to cart" : "Buy Now"} ·{" "}
                  {money(r.price)}
                </button>
              )}
              {r.kind !== "fixed" && (
                <>
                  <p>
                    Final two minutes? Each accepted bid adds two minutes. A
                    reserve may apply.
                  </p>
                  <h3>Bid history</h3>
                  {!history.length && <p>No bids yet</p>}
                  {history.map((h) => (
                    <div className="line" key={h.amount_minor}>
                      Bidder {h.alias} ·{" "}
                      {new Date(h.placed).toLocaleTimeString()}
                      <b>{money(h.amount_minor)}</b>
                    </div>
                  ))}
                </>
              )}
            </section>
          </div>
        )}
        {tab === "Checkout" && (
          <section className="checkout-review">
            <h2>Review checkout</h2>
            <p>
              This records demo orders only. No card details or delivery address
              are collected.
            </p>
            {cart.length ? (
              <>
                <CartLines lines={cart} />
                <div className="row">
                  <b>Total</b>
                  <strong>{money(total)}</strong>
                </div>
                <button className="outline" onClick={() => setCartOpen(true)}>
                  Edit cart
                </button>{" "}
                <button
                  disabled={pending}
                  onClick={() =>
                    run(
                      "checkout",
                      {
                        cart: cart.map(({ id, version, price, quantity }) => ({
                          id,
                          version,
                          price,
                          quantity,
                        })),
                      },
                      (data) => {
                        fill([]);
                        setReceipt(data.orderIds);
                        go("Confirmation");
                      },
                    )
                  }
                >
                  Confirm demo payment
                </button>
              </>
            ) : (
              <p>Your cart is empty.</p>
            )}
          </section>
        )}
        {tab === "Confirmation" && (
          <section>
            <h2>Demo order confirmed</h2>
            <p>Order references {receipt.map((id) => "#" + id).join(", ")}</p>
            <button onClick={() => go("Orders")}>View orders</button>
          </section>
        )}
        {buyer && (tab === "My Bids" || tab === "My wins") && (
          <nav aria-label="Bid activity">
            <button
              className="outline"
              aria-pressed={tab === "My Bids"}
              onClick={() => go("My Bids")}
            >
              All bids
            </button>
            <button
              className="outline"
              aria-pressed={tab === "My wins"}
              onClick={() => go("My wins")}
            >
              Wins
            </button>
          </nav>
        )}
        {tab === "My Bids" && buyer && (
          <MyBids
            bids={myBids}
            error={bidsError}
            loading={bidsLoading}
            open={(item) => go("Listing", item)}
          />
        )}
        {["Orders", "My wins"].includes(tab) && (
          <section>
            <h2>{tab === "My wins" ? "Auction wins" : tab}</h2>
            {!orders.some((o) => tab === "Orders" || o.won) && (
              <p>Nothing here yet.</p>
            )}
            {orders
              .filter((o) => tab === "Orders" || o.won)
              .map((o) => (
                <div className="line" key={o.id}>
                  <div className="order-product">
                    {o.category ? (
                      <Art category={o.category} title={o.title} decorative />
                    ) : (
                      <span
                        role="img"
                        aria-label="Product image unavailable"
                        className="order-image-fallback"
                      >
                        —
                      </span>
                    )}
                    <div>
                      <strong>{o.title}</strong>
                      {o.listing_color && <p>Color: {o.listing_color}</p>}
                      <small>Order reference #{o.id}</small>
                    </div>
                  </div>
                  <strong>{money(o.amount)}</strong>
                  {o.paid ? (
                    <b>Paid · demo</b>
                  ) : (
                    <button
                      onClick={() => run("pay", { id: o.id }, () => go(tab))}
                    >
                      Pay Now · mock
                    </button>
                  )}
                </div>
              ))}
          </section>
        )}
        {(tab === "Support" || tab === "Company") && (
          <Support company={tab === "Company"} />
        )}
      </main>
      {buyer && (
        <CartDrawer
          open={cartOpen}
          close={() => setCartOpen(false)}
          lines={cart}
          change={changeQuantity}
          checkout={() => {
            setCartOpen(false);
            go("Checkout");
          }}
        />
      )}
      <RelayFooter
        shop={shopPage}
        open={go}
        isSeller={admin}
        seller={() => {
          if (admin) {
            open({});
            go("Sell");
          } else if (buyer) {
            go();
            say("Sign out of your buyer account before using Seller sign-in.");
          } else go("Seller sign-in");
        }}
      />

      {(isBrowse || tab === "Listing") && (
        <AskRelay
          key={tab === "Listing" ? id : "market"}
          listing={tab === "Listing" ? r : undefined}
          buyer={buyer}
          onListing={(item) => go("Listing", item)}
          check={(request) => api("check", request)}
        />
      )}
    </>
  );
}
