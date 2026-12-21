import CampaignPhoto from "../Campaign";
import { useState, useEffect, useRef } from "react";
import Head from "next/head";
import Art from "../Art";
import Editor from "../Editor";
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
async function api(route, data = {}) {
  const r = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const json = await r.json();
  if (!r.ok) throw Error(json.error);
  return json;
}
export default function Home() {
  const [rows, list] = useState<Listing[]>([]),
    [now, tick] = useState(0),
    [online, live] = useState(false);
  const [user, login] = useState<any>({}),
    [tab, page] = useState("Market"),
    [id, select] = useState(0);
  const [q, search] = useState(""),
    [cat, filter] = useState("All categories"),
    [sort, order] = useState("Newest");
  const [cart, fill] = useState<Listing[]>([]),
    [orders, load] = useState<Order[]>([]),
    [history, record] = useState<Bid[]>([]);
  const [message, say] = useState(""),
    [pending, wait] = useState(false),
    [edit, open] = useState<any>({});
  const [question, ask] = useState(""),
    [result, show] = useState<any>(null),
    [amount, set] = useState("");
  const clock = useRef({ at: 0, base: 0 });
  useEffect(() => {
    api("me")
      .then(login)
      .catch(() => say("Reconnect to sign in"));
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
  const r = rows.find((x) => x.id === id);
  const buyer = user.role === "buyer",
    admin = user.role === "admin";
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
    show(null);
    ask("");
    set("");
    record([]);
    window.scrollTo(0, 0);
    if (t === "Orders" || t === "My wins")
      api("orders")
        .then(load)
        .catch((e) => say(e.message));
  }
  function signed(u) {
    login(u);
    fill([]);
    load([]);
    go();
  }
  const visible = rows
    .filter(
      (x) =>
        (cat === "All categories" || x.category === cat) &&
        [x.title, x.tags, x.description, x.category]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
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
    document.getElementById("catalogue")?.scrollIntoView();
  }
  const picks = rows
    .filter((x) => x.stock && !x.outcome)
    .slice(0, 8)
    .reverse();
  const total = cart.reduce((s, x) => s + x.price, 0);
  return (
    <>
      <Head>
        <title>Relay · Gear market</title>
      </Head>
      <header>
        <button className="logo" onClick={() => go()}>
          Relay
        </button>
        <nav>
          {[
            "Market",
            ...(buyer ? ["My wins", "Orders", "Cart"] : admin ? ["Sell"] : []),
          ].map((t) => (
            <button
              key={t}
              className={tab === t ? "on" : ""}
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
            onClick={() =>
              user.email ? run("logout", {}, signed) : go("Sign in")
            }
          >
            {user.email ? user.email.split("@")[0] + " · Sign out" : "Sign in"}
          </button>
        </nav>
      </header>
      <main>
        {tab !== "Market" && (
          <button className="back" onClick={() => go()}>
            ← Market
          </button>
        )}
        {(pending || message || !online) && (
          <aside role="status">
            {pending ? "Working…" : message || "Connecting to live market…"}
          </aside>
        )}
        {tab === "Market" && (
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
                  <button onClick={() => browse("All categories", "Newest")}>
                    Shop all gear <span aria-hidden>→</span>
                  </button>
                  <button
                    className="outline"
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
            <div className="row heading">
              <h2>Explore the collection</h2>
              <div className="arrows">
                <button
                  aria-label="Previous products"
                  onClick={() => slide(-1)}
                >
                  ←
                </button>
                <button aria-label="Next products" onClick={() => slide(1)}>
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
                  onClick={() => go("Listing", x.id)}
                >
                  <Art category={x.category} />
                  <div>
                    <small>{x.category}</small>
                    <h3>{x.title}</h3>
                    <span>
                      {x.kind === "fixed"
                        ? "Price"
                        : x.high
                          ? "High bid"
                          : "Starts at"}{" "}
                      {money(price(x))}
                    </span>
                  </div>
                  <i aria-hidden>→</i>
                </button>
              ))}
            </div>
            <div id="catalogue" className="row heading">
              <h2>All gear</h2>
              <small>
                {online ? "Live" : "Connecting"} · {visible.length} listings
              </small>
            </div>
            <div className="cats">
              {["All categories", "Audio", "Cameras", "Power", "Computing"].map(
                (c) => (
                  <button
                    key={c}
                    aria-pressed={cat === c}
                    onClick={() => filter(c)}
                  >
                    {c === "All categories" ? "All" : c}
                  </button>
                ),
              )}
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
                {[
                  "All categories",
                  "Power",
                  "Audio",
                  "Cameras",
                  "Computing",
                ].map((x) => (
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
                  className="card"
                  key={x.id}
                  onClick={() => go("Listing", x.id)}
                >
                  <Art category={x.category} />
                  <div className="meta">
                    <small>
                      {x.kind === "hybrid"
                        ? "Auction + Buy Now"
                        : x.kind === "fixed"
                          ? "Fixed price"
                          : "Auction"}
                    </small>
                    <h3>{x.title}</h3>
                    <div className="row figures">
                      <div>
                        <span>
                          {x.high
                            ? "High bid"
                            : x.kind === "fixed"
                              ? "Price"
                              : "Starting bid"}
                        </span>
                        <strong>{money(price(x))}</strong>
                      </div>
                      <div>
                        <span>
                          {x.outcome
                            ? "Result"
                            : x.kind === "fixed"
                              ? "Stock"
                              : Date.parse(x.starts) > now
                                ? "Scheduled"
                                : "Time left"}
                        </span>
                        <time>{timing(x, now)}</time>
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {!visible.length && online && (
              <p>No matches. Try a different search or category.</p>
            )}
          </>
        )}
        {tab === "Sign in" && (
          <section>
            <h2>Account</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) || "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                  signed,
                );
              }}
            >
              <label>
                Email
                <input required name="email" type="email" />
              </label>
              <label>
                Password
                <input required minLength={8} name="password" type="password" />
              </label>
              <button value="login">Sign in</button>{" "}
              <button value="signup">Create buyer account</button>
            </form>
          </section>
        )}
        {tab === "Sell" && (
          <Editor initial={edit} run={run} done={() => go()} />
        )}
        {tab === "Listing" && r && (
          <div className="detail">
            <div>
              <Art category={r.category} />
              <h3>Product details</h3>
              <p>{r.description}</p>
              {Object.entries(r.specs).map(([k, v]) => (
                <div className="line" key={k}>
                  {k}
                  <b>{String(v)}</b>
                </div>
              ))}
              <p>{r.tags}</p>
              {buyer && (
                <section>
                  <h3>Buyer Compatibility Check</h3>
                  <label>
                    Minimum power or connector
                    <input
                      placeholder="45 W or USB-C"
                      value={question}
                      onChange={(e) => {
                        ask(e.target.value);
                        show(null);
                      }}
                    />
                  </label>
                  <button
                    disabled={pending}
                    onClick={() =>
                      run(
                        "check",
                        { id, version: r.version, question },
                        (data) => show({ ...data, version: r.version }),
                      )
                    }
                  >
                    Check compatibility
                  </button>
                  {result && result.version === r.version && (
                    <aside>
                      <b>{result.verdict}</b> {result.reason}
                      <p>{result.model}</p>
                    </aside>
                  )}
                </section>
              )}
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
                <button onClick={() => go("Sign in")}>
                  Sign in to participate
                </button>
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
                  disabled={cart.some((c) => c.id === id)}
                  onClick={() => {
                    fill([...cart, r]);
                    say("Added to cart");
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
        {tab === "Cart" && (
          <section>
            <h2>Cart · {money(total)}</h2>
            {cart.map((x) => (
              <div key={x.id} className="line">
                {x.title} · {money(x.price)}
                <button onClick={() => fill(cart.filter((c) => c.id !== x.id))}>
                  Remove
                </button>
              </div>
            ))}
            {cart.length > 0 && (
              <button
                disabled={pending}
                onClick={() =>
                  run(
                    "checkout",
                    {
                      cart: cart.map(({ id, version, price }) => ({
                        id,
                        version,
                        price,
                      })),
                    },
                    () => {
                      fill([]);
                      go("Orders");
                    },
                  )
                }
              >
                Mock checkout · {money(total)}
              </button>
            )}
          </section>
        )}
        {["Orders", "My wins"].includes(tab) && (
          <section>
            <h2>{tab}</h2>
            {!orders.some((o) => tab === "Orders" || o.won) && (
              <p>Nothing here yet.</p>
            )}
            {orders
              .filter((o) => tab === "Orders" || o.won)
              .map((o) => (
                <div className="line" key={o.id}>
                  #{o.id} · {o.title} · {money(o.amount)}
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
      </main>
    </>
  );
}
