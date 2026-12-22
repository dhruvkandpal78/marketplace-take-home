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
  studio: boolean;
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
const maxBidPaise = 2_000_000_000; // Bid API integer limit.
function bidPaise(value: string) {
  const text = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return NaN;
  const [rupees, fraction = ""] = text.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}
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
  const [authRole, setAuthRole] = useState<"buyer" | "seller">("buyer");
  const [authError, setAuthError] = useState("");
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
      if (user.role === "buyer") {
        go("Buyer dashboard");
        say("Sign out of your buyer account to sign in as a seller.");
      } else if (user.role === "seller" || user.role === "admin") {
        go("Seller dashboard");
      } else {
        setAuthRole("seller");
        go("Sign in");
      }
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
    seller = user.role === "seller" || user.role === "admin";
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
  async function run(route, data, done, onError = say) {
    if (pending) return;
    wait(true);
    say("");
    try {
      await done(await api(route, data));
    } catch (e: any) {
      onError(e.message);
    } finally {
      wait(false);
    }
  }
  function go(t = "Market", item = 0) {
    select(item);
    page(t);
    say("");
    setAuthError("");
    set("");
    record([]);
    window.scrollTo(0, 0);
    if (t === "Orders" || t === "My wins")
      api("orders")
        .then(load)
        .catch((e) => say(e.message));
  }
  function startSignIn(role: "buyer" | "seller") {
    setAuthRole(role);
    go("Sign in");
  }
  function account() {
    go(buyer ? "Buyer dashboard" : seller ? "Seller dashboard" : "Account");
  }
  function signed(u) {
    login(u);
    fill([]);
    load([]);
    open({});
    setCartOpen(false);
    go(
      u.role === "buyer"
        ? "Buyer dashboard"
        : u.email
          ? "Seller dashboard"
          : "Account",
    );
  }
  const creating = tab === "Create account";
  async function submitAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setAuthError("");
    if (creating && !String(data.email).toLowerCase().endsWith("@demo.test")) {
      setAuthError(
        "Use an address ending in @demo.test, such as name@demo.test.",
      );
      return;
    }
    wait(true);
    try {
      signed(
        await api(creating ? "signup" : "login", { ...data, role: authRole }),
      );
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Try again.");
    } finally {
      wait(false);
    }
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
  const minimum = r && (r.high === null ? r.floor : r.high + r.step);
  const amountPaise = bidPaise(amount);
  const bidError =
    minimum > maxBidPaise
      ? "The minimum exceeds Relay’s bid limit."
      : !amount
        ? ""
        : Number.isNaN(amountPaise)
          ? "Enter a rupee amount with up to two decimal places."
          : amountPaise > maxBidPaise
            ? `Enter a bid of ${money(maxBidPaise)} or less.`
            : amountPaise < minimum
              ? `Enter at least ${money(minimum)}.`
              : "";
  function steppedBid(direction: number) {
    if (!Number.isFinite(amountPaise) || amountPaise < minimum) return minimum;
    return Math.max(minimum, amountPaise + direction * r.step);
  }
  function stepBid(direction: number) {
    const next = steppedBid(direction);
    if (!pending && next <= maxBidPaise) set(String(next / 100));
  }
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
  const variantInfo = (item: Listing) =>
    item.studio && Object.hasOwn(variants, item.title)
      ? variants[item.title as keyof typeof variants]
      : undefined;
  const groupTitle = (item: Listing) =>
    (variantInfo(item)?.family ?? item.title)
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
      categoryFamilies.get(item.category)?.add(groupTitle(item));
    }
  }
  const rankedCategories = categories
    .map((name) => ({
      name,
      count: categoryFamilies.get(name)?.size ?? 0,
    }))
    .sort((a, b) => b.count - a.count);
  const categoryHighlights = ["Smartphones", "Audio", "Cameras"];
  const otherCategories = rankedCategories.filter(
    ({ name }) => !categoryHighlights.includes(name),
  );
  function categoryCard(name: string, count: number) {
    return (
      <button
        key={name}
        type="button"
        className="category-card"
        onClick={() => browse(name, "Newest")}
      >
        <div className="category-art">
          <Art category={name} decorative />
        </div>
        <div className="category-caption">
          <span>{name}</span>
          {online && (
            <small>
              {count} {count === 1 ? "product" : "products"}
            </small>
          )}
        </div>
      </button>
    );
  }
  const heroFamilies = new Set(
    rows.filter((item) => heroIds.has(item.id)).map((item) => groupTitle(item)),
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
    pickedTitles.add(groupTitle(item));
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
        item.category === category && !pickedTitles.has(groupTitle(item)),
    );
    if (item) choose(item);
  }
  for (const item of [
    ...candidates.filter((item) => !heroFamilies.has(groupTitle(item))),
    ...candidates.filter((item) => heroFamilies.has(groupTitle(item))),
  ]) {
    if (picks.length === 8) break;
    if (!pickedTitles.has(groupTitle(item))) choose(item);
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
          <button
            className="relay-control relay-secondary"
            disabled={!sessionReady}
            onClick={account}
          >
            Account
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
                  <div className="category-highlights">
                    {categoryHighlights.map((name) =>
                      categoryCard(name, categoryFamilies.get(name)?.size ?? 0),
                    )}
                  </div>
                  <div className="category-directory">
                    {otherCategories.map(({ name, count }) =>
                      categoryCard(name, count),
                    )}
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
                    onClick={() => startSignIn("buyer")}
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
        {tab === "Account" && !user.email && (
          <section className="account-form">
            <h1>Account</h1>
            <div className="account-actions">
              <button
                className="relay-control relay-primary"
                onClick={() => startSignIn("buyer")}
              >
                Sign in as a buyer
              </button>
              <button className="outline" onClick={() => startSignIn("seller")}>
                Sign in as a seller
              </button>
            </div>
          </section>
        )}
        {["Sign in", "Create account"].includes(tab) && !user.email && (
          <section className="account-form auth-card" key={tab + authRole}>
            <h1>
              {creating
                ? `Create a ${authRole} account`
                : `Sign in as a ${authRole}`}
            </h1>
            <form onSubmit={submitAccount}>
              <label>
                Email
                <input
                  required
                  name="email"
                  type="email"
                  maxLength={150}
                  autoComplete="email"
                  aria-describedby={creating ? "demo-email-help" : undefined}
                />
                {creating && (
                  <small id="demo-email-help">
                    Use a fictional address such as name@demo.test.
                  </small>
                )}
              </label>
              <label>
                Password
                <input
                  required
                  minLength={8}
                  maxLength={100}
                  name="password"
                  type="password"
                  autoComplete={creating ? "new-password" : "current-password"}
                />
                {creating && (
                  <small>
                    Use at least 8 characters and a password you don’t use
                    elsewhere.
                  </small>
                )}
              </label>
              {authError && (
                <p className="account-error" role="alert">
                  {authError}
                </p>
              )}
              <button
                className="relay-control relay-primary"
                type="submit"
                disabled={pending}
              >
                {creating ? "Create account" : "Sign in"}
              </button>
            </form>
            <div className="auth-actions">
              <button
                className="relay-control relay-secondary"
                onClick={() => go(creating ? "Sign in" : "Create account")}
              >
                {creating ? "Back to sign in" : `Create a ${authRole} account`}
              </button>
              <button
                className="auth-back relay-control relay-quiet"
                onClick={account}
              >
                Back to Account
              </button>
            </div>
          </section>
        )}
        {tab === "Buyer dashboard" && buyer && (
          <section className="account-dashboard">
            <h1>Buyer dashboard</h1>
            <p>{user.email}</p>
            <div className="account-actions">
              <button
                className="relay-control relay-primary"
                onClick={() => setCartOpen(true)}
              >
                Cart
              </button>
              <button
                className="relay-control relay-secondary"
                onClick={() => go("My Bids")}
              >
                My Bids
              </button>
              <button
                className="relay-control relay-secondary"
                onClick={() => go("My wins")}
              >
                Auction wins
              </button>
              <button
                className="relay-control relay-secondary"
                onClick={() => go("Orders")}
              >
                Orders
              </button>
              <button
                className="relay-control relay-secondary"
                onClick={() => run("logout", {}, signed)}
              >
                Sign out
              </button>
            </div>
          </section>
        )}
        {["Seller dashboard", "Listing editor"].includes(tab) && seller && (
          <div className="seller-studio">
            <section className="account-dashboard">
              <h1>Seller dashboard</h1>
              <p>{user.email}</p>
              <p>
                Save listings as private drafts. When a fictional fixed-price
                listing is ready, open the draft and choose Publish listing.
              </p>
              <div className="account-actions">
                {tab === "Seller dashboard" ? (
                  <button
                    className="relay-control relay-primary"
                    onClick={() => {
                      open({});
                      go("Listing editor");
                    }}
                  >
                    New listing
                  </button>
                ) : (
                  <button
                    className="relay-control relay-secondary"
                    onClick={() => go("Seller dashboard")}
                  >
                    Back to your listings
                  </button>
                )}
                <button
                  className="relay-control relay-secondary"
                  onClick={() => run("logout", {}, signed)}
                >
                  Sign out
                </button>
              </div>
            </section>
            {tab === "Listing editor" ? (
              <Editor
                key={edit.id ?? "new"}
                initial={edit}
                run={run}
                pending={pending}
                done={() => {
                  open({});
                  setSellerRevision((n) => n + 1);
                  go("Seller dashboard");
                  say(
                    edit.id && !edit.demo_private
                      ? "Listing saved"
                      : "Private draft saved",
                  );
                }}
                published={() => {
                  open({});
                  setSellerRevision((n) => n + 1);
                  go("Seller dashboard");
                  say("Listing published");
                }}
              />
            ) : (
              <SellerInventory
                load={loadSellerInventory}
                revision={sellerRevision}
                edit={(id) =>
                  run("edit", { id }, (data) => {
                    open(data);
                    go("Listing editor");
                  })
                }
              />
            )}
          </div>
        )}
        {tab === "Listing" && r && (
          <div className="detail">
            <div>
              <ProductGallery key={r.id} item={r} />
              {r.kind === "fixed" && variantInfo(r) && (
                <fieldset className="color-variants">
                  <legend>Color options</legend>
                  {rows
                    .filter(
                      (item) =>
                        item.kind === "fixed" &&
                        variantInfo(item)?.family === variantInfo(r)?.family &&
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
                <button
                  className="relay-control relay-primary"
                  onClick={() => startSignIn("buyer")}
                >
                  Sign in to participate
                </button>
              )}
              {user.role === "admin" && (
                <button
                  onClick={() =>
                    run("edit", { id }, (data) => {
                      open(data);
                      go("Listing editor");
                    })
                  }
                >
                  Edit listing
                </button>
              )}
              {buyer && active && r.kind !== "fixed" && (
                <>
                  <label htmlFor="bid-amount">
                    Bid in ₹ · minimum {money(minimum)} · step {money(r.step)}
                  </label>
                  <div className="relay-bid-amount">
                    <input
                      id="bid-amount"
                      inputMode="decimal"
                      value={amount}
                      disabled={pending}
                      placeholder={String(minimum / 100)}
                      aria-invalid={!!bidError}
                      aria-describedby="bid-amount-feedback"
                      onChange={(e) => set(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                          e.preventDefault();
                          stepBid(e.key === "ArrowUp" ? 1 : -1);
                        }
                      }}
                    />
                    {[
                      { direction: -1, label: "Decrease bid", glyph: "↓" },
                      { direction: 1, label: "Increase bid", glyph: "↑" },
                    ].map(({ direction, label, glyph }) => (
                      <button
                        key={direction}
                        type="button"
                        className="relay-control relay-secondary relay-compact relay-icon"
                        aria-label={label}
                        disabled={
                          pending ||
                          steppedBid(direction) > maxBidPaise ||
                          steppedBid(direction) === amountPaise
                        }
                        onClick={() => stepBid(direction)}
                      >
                        {glyph}
                      </button>
                    ))}
                  </div>
                  <div id="bid-amount-feedback" aria-live="polite">
                    {bidError}
                  </div>
                  <button
                    disabled={pending || !amount || !!bidError}
                    onClick={() =>
                      run("bid", { id, amount: amountPaise }, () => {
                        say("Bid accepted");
                        set("");
                      })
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
        {buyer && ["Orders", "My wins"].includes(tab) && (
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
      <RelayFooter shop={shopPage} open={go} />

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
