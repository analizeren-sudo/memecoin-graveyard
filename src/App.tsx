import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import confetti from "canvas-confetti";
import { fetchAutopsy, fetchGraveyard, isSolAddress, resolveAddress, type Autopsy, type Graveyard } from "./api";
import { mintTombstone } from "./mint";
import { encodeCert, lifeText, type Cert } from "../functions/_lib/tomb";
import { CandleChart, fmtMoney } from "./CandleChart";
import { Button } from "./components/ui/button";
import { Card } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Input } from "./components/ui/input";
import { Marquee } from "./components/ui/marquee";
import { cn } from "./lib/utils";
import { StatsPage } from "./Stats";

const EXAMPLE_TOKEN = "3GP5xgK7cdSeWkgmcAh4vomARuDYoWi89saU3AKZnhKm";
// Facts from the real autopsy of the example token (CoinGecko onchain data, Oct 16 2026).
const EXAMPLE_CERT: Cert = { a: EXAMPLE_TOKEN, n: "Irene The Orangutan", s: "Irene", b: 1792143200, d: 1792148006, l: 0, h: 1.34, c: "Liquidity removed", p: -100 };
const STONE_COLORS = ["bg-main", "bg-pink", "bg-cyan", "bg-purple", "bg-white"];

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : n >= 1 ? `$${n.toFixed(0)}` : n > 0 ? "<$1" : "$0";
const when = (ts: number | null | undefined) =>
  ts ? new Date(ts * 1000).toLocaleString("en-GB", { month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "—";
const price = (p: number | null) => (p === null ? "—" : p >= 0.01 ? `$${p.toFixed(4)}` : `$${p.toPrecision(3)}`);
// Spam airdrops land as tiny fractions of a token; real bags are whole tokens.
const isDust = (g: { balance: number; traded: boolean }) => !g.traded && g.balance < 1;
const gtToken = (a: string) => `https://www.geckoterminal.com/solana/tokens/${a}`;
const gtPool = (a: string) => `https://www.geckoterminal.com/solana/pools/${a}`;
const cgCoin = (id: string) => `https://www.coingecko.com/en/coins/${id}`;
/** 4300s → "1h 11m", 3d → "3d 4h", long → "1y 2mo". */
function dur(sec: number): string {
  const m = Math.round(Math.abs(sec) / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 60) return `${m}m`;
  if (h < 48) return `${h}h ${m % 60}m`;
  if (d < 60) return `${d}d ${h % 24}h`;
  const mo = Math.floor(d / 30.44);
  return mo < 24 ? `${mo}mo ${Math.floor(d - mo * 30.44)}d` : `${Math.floor(mo / 12)}y ${mo % 12}mo`;
}
const DEX_NAMES: Record<string, string> = {
  pumpswap: "PumpSwap", "pump-fun": "pump.fun", "meteora-damm-v2": "Meteora DAMM v2", "meteora-dbc": "Meteora DBC", meteora: "Meteora",
  raydium: "Raydium", "raydium-clmm": "Raydium CLMM", "raydium-cp": "Raydium CPMM", "raydium-launchlab": "Raydium LaunchLab", orca: "Orca", "orca-whirlpool": "Orca Whirlpool",
};
const dexName = (d: string | null) => (d ? DEX_NAMES[d] ?? d.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ") : null);
const CAUSE_PHRASE: Record<string, string> = {
  liquidity: "a sudden liquidity removal", crash: "a sudden crash", exodus: "a holder exodus", concentration: "concentrated supply",
  bleed: "a slow bleed", silence: "loneliness: nobody traded it anymore", unknown: "causes unknown",
};
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const EPITAPHS: Record<string, string> = {
  liquidity: "The liquidity left before you did.",
  crash: "Went to zero faster than you could type “wagmi”.",
  exodus: "Everyone left the group chat.",
  concentration: "A handful of wallets held the shovel.",
  bleed: "Died slowly, one red candle at a time.",
  silence: "Nobody trades here anymore. Not even the bots.",
  unknown: "Gone, and the chain keeps its secrets.",
};

const LOADING_LINES = ["Grabbing the shovel…", "Digging up the bags…", "Asking CoinGecko for the medical records…", "Checking for a pulse…", "Reading the last candles…"];

type View = { kind: "home" } | { kind: "stats" } | { kind: "yard"; wallet: string } | { kind: "autopsy"; token: string; from?: string };

function setUrl(v: View) {
  const u = new URL(window.location.href);
  u.search = "";
  u.pathname = v.kind === "stats" ? "/admin" : "/";
  if (v.kind === "yard") u.searchParams.set("wallet", v.wallet);
  if (v.kind === "autopsy") u.searchParams.set("token", v.token);
  window.history.pushState(v, "", u.toString());
}
function viewFromUrl(): View {
  if (window.location.pathname.replace(/\/$/, "") === "/admin") return { kind: "stats" };
  const q = new URLSearchParams(window.location.search);
  const t = q.get("token"), w = q.get("wallet");
  if (t && isSolAddress(t)) return { kind: "autopsy", token: t };
  if (w && isSolAddress(w)) return { kind: "yard", wallet: w };
  return { kind: "home" };
}

export default function App() {
  const [view, setView] = useState<View>(viewFromUrl);
  const go = useCallback((v: View) => { setView(v); setUrl(v); window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setView((e.state as View) ?? viewFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b-2 border-border bg-secondary-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <a href="/" onClick={(e) => { e.preventDefault(); go({ kind: "home" }); }} className="flex items-center gap-2">
            <span className="text-3xl">🪦</span>
            <span className="font-display text-2xl leading-none">Memecoin Graveyard</span>
          </a>
          <div className="flex items-center gap-3">
            <Badge className="hidden sm:inline-flex bg-main">data by CoinGecko API · Solana</Badge>
          </div>
        </div>
      </header>
      <Marquee className="bg-foreground text-background" items={["R.I.P. to your bags", "💀", "onchain autopsies", "🪦", "no price predictions, only post-mortems", "👻", "not financial advice", "⚰️", "data by CoinGecko", "🕯️", "built on Solana", "💀"]} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {view.kind === "stats" && <StatsPage onToken={(t) => go({ kind: "autopsy", token: t })} />}
        {view.kind === "home" && <Home onWallet={(w) => go({ kind: "yard", wallet: w })} onToken={(t) => go({ kind: "autopsy", token: t })} />}
        {view.kind === "yard" && <Yard wallet={view.wallet} onOpen={(t) => go({ kind: "autopsy", token: t, from: view.wallet })} onHome={() => go({ kind: "home" })} />}
        {view.kind === "autopsy" && (
          <AutopsyPage token={view.token} onBack={() => (view.from ? go({ kind: "yard", wallet: view.from }) : go({ kind: "home" }))} backLabel={view.from ? "Back to the graveyard" : "Dig up another one"} />
        )}
      </main>

      <footer className="border-t-2 border-border bg-secondary-background">
        <div className="mx-auto max-w-6xl px-4 py-5 text-xs leading-relaxed">
          Market &amp; onchain data by <a className="underline font-bold" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> ·
          tombstones minted on Solana (Metaplex Core) · built for the Long Tail hackathon by Superteam × CoinGecko.
          Memecoin Graveyard only reads history. Nothing here is financial advice or a prediction.
        </div>
      </footer>
    </div>
  );
}

/* ───────────────────────────── Home ───────────────────────────── */

function Home({ onWallet, onToken }: { onWallet: (w: string) => void; onToken: (t: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!isSolAddress(v)) return setErr("That's not a Solana address. It should look like 7xKX…9fQ2 (32–44 characters).");
    setErr(null); setBusy(true);
    try {
      const r = await resolveAddress(v);
      r.kind === "token" ? onToken(v) : onWallet(v);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-12">
      <section className="relative pt-4 text-center">
        <span className="pointer-events-none absolute left-2 top-6 hidden text-6xl animate-float md:block">👻</span>
        <span className="pointer-events-none absolute right-4 top-24 hidden text-5xl animate-float md:block" style={{ animationDelay: "1.2s" }}>💀</span>
        <Badge className="mb-5 bg-pink text-sm">Solana memecoin morgue</Badge>
        <h1 className="mx-auto max-w-4xl text-5xl leading-[0.95] sm:text-7xl md:text-8xl">
          What <span className="inline-block -rotate-2 rounded-base border-2 border-border bg-main px-3 shadow-shadow">killed</span> your memecoin?
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg sm:text-xl">
          Paste a Solana wallet. We dig up every dead token in it and run an onchain autopsy: <b>time of death, cause of death, how long it lived.</b>
        </p>

        <form onSubmit={submit} className="mx-auto mt-8 flex max-w-2xl flex-col gap-3 sm:flex-row">
          <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste a wallet or token address" spellCheck={false} autoFocus className="font-mono text-sm sm:text-base" aria-label="Solana wallet or token address" />
          <Button type="submit" size="lg" disabled={busy} className="h-14 text-xl font-display">{busy ? "Digging…" : "Dig 🪦"}</Button>
        </form>
        {err && <p className="mt-3 font-bold text-red">{err}</p>}
        <p className="mt-4 text-sm">
          Works with any Solana wallet or token address. Nothing to connect.
        </p>
      </section>

      <button onClick={() => onToken(EXAMPLE_TOKEN)} className="group mx-auto flex w-full max-w-3xl cursor-pointer flex-col items-center gap-5 rounded-base border-2 border-border bg-foreground p-5 text-left text-background shadow-big transition-all hover:translate-x-1 hover:translate-y-1 hover:shadow-none sm:flex-row">
        <img src={`/api/tomb?v=5&d=${encodeCert(EXAMPLE_CERT)}`} alt="Example tombstone" className="w-40 flex-none -rotate-3 rounded-base border-2 border-background transition-transform group-hover:rotate-2" />
        <div>
          <Badge className="bg-red text-white">Real example · from onchain data</Badge>
          <p className="mt-2 font-display text-3xl leading-tight sm:text-4xl">$IRENE lived <span className="text-main">1h 20m</span>.</p>
          <p className="mt-1">Launched at a $47K market cap, pumped to $239K in 70 minutes, then $38.6K of liquidity left in one transaction at 10:53 UTC. Market cap today: about $0. Holders: 2,129 → 14.</p>
          <p className="mt-3 font-bold text-main group-hover:underline">Read the full autopsy →</p>
        </div>
      </button>

      <section className="grid gap-5 sm:grid-cols-3">
        {[
          { n: "1", t: "Paste a wallet", d: "Read-only. No connecting, no signing, no keys.", c: "bg-cyan", e: "🔎" },
          { n: "2", t: "Read the autopsy", d: "Born, peaked, died. Liquidity, holders and the likely cause, from onchain data.", c: "bg-pink", e: "🩻" },
          { n: "3", t: "Bury it on Solana", d: "Mint a tombstone NFT as its death certificate. Optional, for closure.", c: "bg-main", e: "⚰️" },
        ].map((s, i) => (
          <Card key={s.n} className={cn("p-5 animate-rise", s.c)} style={{ animationDelay: `${i * 0.08}s` }}>
            <div className="flex items-center justify-between">
              <span className="font-display text-4xl">{s.n}</span>
              <span className="text-4xl">{s.e}</span>
            </div>
            <h3 className="mt-2 text-2xl">{s.t}</h3>
            <p className="mt-1 text-sm">{s.d}</p>
          </Card>
        ))}
      </section>
    </div>
  );
}

/* ───────────────────────────── Loading / errors ───────────────────────────── */

function Digging({ big }: { big?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % LOADING_LINES.length), 1400); return () => clearInterval(t); }, []);
  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 text-center", big ? "py-24" : "py-10")}>
      <span className="text-7xl animate-float">⛏️</span>
      <p className="font-display text-3xl">{LOADING_LINES[i]}</p>
    </div>
  );
}

function Oops({ msg, onHome }: { msg: string; onHome: () => void }) {
  return (
    <Card className="mx-auto max-w-xl bg-red p-6 text-center text-white">
      <p className="text-5xl">🫠</p>
      <h2 className="mt-2 text-3xl">The shovel broke</h2>
      <p className="mt-2">{msg}</p>
      <Button variant="neutral" className="mt-4" onClick={onHome}>Try another address</Button>
    </Card>
  );
}

/* ───────────────────────────── Graveyard ───────────────────────────── */

function Yard({ wallet, onOpen, onHome }: { wallet: string; onOpen: (t: string) => void; onHome: () => void }) {
  const [yard, setYard] = useState<Graveyard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "dead" | "critical">("all");
  const [q, setQ] = useState("");
  const [hideDust, setHideDust] = useState(true);

  useEffect(() => {
    let live = true;
    setYard(null); setErr(null);
    fetchGraveyard(wallet).then((y) => live && setYard(y)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [wallet]);

  const shown = useMemo(() => {
    if (!yard) return [];
    const s = q.trim().toLowerCase();
    return yard.graves.filter((g) => (!hideDust || !isDust(g)) && (filter === "all" || g.status === filter) && (!s || g.symbol.toLowerCase().includes(s) || g.name.toLowerCase().includes(s)));
  }, [yard, filter, q, hideDust]);

  if (err) return <Oops msg={err} onHome={onHome} />;
  if (!yard) return <Digging big />;

  const dust = yard.graves.filter(isDust).length;
  const pool = hideDust ? yard.graves.filter((g) => !isDust(g)) : yard.graves;
  const dead = pool.filter((g) => g.status === "dead").length;
  const crit = pool.length - dead;
  const spentOnDead = pool.filter((g) => g.status === "dead").reduce((sum, g) => sum + (g.boughtUsd ?? 0), 0);
  const counted = yard.total - (hideDust ? dust : 0);
  const mortality = counted > 0 ? Math.round((dead / counted) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_1fr]">
        <Card className="bg-foreground p-6 text-background">
          <p className="font-mono text-xs uppercase tracking-widest opacity-70">Wallet {short(wallet)}</p>
          <h2 className="mt-1 text-5xl leading-none text-main">{dead} dead</h2>
          <p className="mt-2 text-sm opacity-80">{yard.total} tokens found ({yard.traded} traded, {yard.held} held) · {crit} in the ICU · {yard.alive} still breathing{hideDust && dust ? ` · ${dust} dust hidden` : ""}</p>
        </Card>
        <Card className="bg-pink p-6">
          <p className="font-mono text-xs uppercase tracking-widest">{spentOnDead > 0 ? "Spent on tokens now dead" : "Mortality rate"}</p>
          <p className="font-display text-6xl leading-none">{spentOnDead > 0 ? usd(spentOnDead) : `${mortality}%`}</p>
          {spentOnDead > 0 && <p className="mt-1 text-sm">total buys into this wallet's dead tokens · mortality {mortality}%</p>}
        </Card>
        <Card className="bg-cyan p-6 text-sm">
          <b>How we tell:</b> dead = under $1K of liquidity left, or under $10 traded in 24h. ICU = under $10K liquidity or under $500 traded. Tap any stone for its autopsy.
        </Card>
      </div>

      {yard.graves.length === 0 ? (
        <Card className="bg-main p-10 text-center">
          <p className="text-6xl">😇</p>
          <h3 className="mt-2 text-3xl">No graves here</h3>
          <p>This wallet has no dead tokens. Careful, or lucky.</p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {(["all", "dead", "critical"] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "default" : "neutral"} onClick={() => setFilter(f)}>
                {f === "all" ? `All (${pool.length})` : f === "dead" ? `💀 Dead (${dead})` : `🚑 ICU (${crit})`}
              </Button>
            ))}
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a ticker…" className="h-9 max-w-52 text-sm" aria-label="Filter by ticker" />
            {dust > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={hideDust} onChange={(e) => setHideDust(e.target.checked)} className="h-5 w-5 accent-black" />
                Hide {dust} airdrop dust {dust === 1 ? "token" : "tokens"} (you hold less than 1)
              </label>
            )}
          </div>
          {shown.length === 0 && (
            <Card className="bg-white p-6 text-center">Nothing matches. {hideDust && dust > 0 ? "Try showing the airdrop dust." : "Try another filter."}</Card>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {shown.slice(0, 150).map((g, i) => (
              <button
                key={g.address}
                onClick={() => onOpen(g.address)}
                className={cn(
                  "stone-shape group relative flex min-h-48 cursor-pointer flex-col items-center border-2 border-border px-3 pb-3 pt-7 text-center shadow-shadow transition-all hover:-translate-y-1 hover:animate-wobble animate-rise",
                  g.status === "critical" ? "bg-orange [background-image:repeating-linear-gradient(45deg,transparent_0_10px,#0b0b0b14_10px_20px)]" : STONE_COLORS[hash(g.address) % STONE_COLORS.length],
                )}
                style={{ animationDelay: `${Math.min(i, 20) * 0.03}s` }}
              >
                <span className="font-mono text-[10px] font-bold tracking-[3px]">{g.status === "dead" ? "R.I.P." : "ICU 🚑"}</span>
                <span className="mt-2 w-full truncate font-display text-2xl">${g.symbol}</span>
                <span className="w-full truncate text-xs italic">{g.name}</span>
                {g.traded && (g.boughtUsd ?? 0) > 0 && (
                  <span className="mt-2 font-mono text-[11px] font-bold leading-tight">in {usd(g.boughtUsd)} · out {usd(g.soldUsd)}</span>
                )}
                <span className="mt-auto rounded-base border-2 border-border bg-white px-2 py-0.5 font-mono text-[10px]">
                  liq {usd(g.reserveUsd)}{g.volume24hUsd !== null && g.volume24hUsd < 10 ? " · no pulse" : ""}
                </span>
                <span className="absolute -bottom-3 left-1/2 hidden -translate-x-1/2 rounded-base border-2 border-border bg-foreground px-2 text-[10px] font-bold text-background group-hover:block">AUTOPSY →</span>
              </button>
            ))}
          </div>
          {shown.length > 150 && <p className="text-center text-sm">Showing 150 of {shown.length}. Use the filter to find a ticker.</p>}
        </>
      )}
    </div>
  );
}

/* ───────────────────────────── Autopsy ───────────────────────────── */

function AutopsyPage({ token, onBack, backLabel }: { token: string; onBack: () => void; backLabel: string }) {
  const [a, setA] = useState<Autopsy | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setA(null); setErr(null);
    fetchAutopsy(token).then((x) => live && setA(x)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [token]);

  useEffect(() => {
    if (a) document.title = `${a.status === "dead" ? "R.I.P." : a.status === "critical" ? "ICU:" : "Alive:"} $${a.symbol} — Memecoin Graveyard`;
    return () => { document.title = "Memecoin Graveyard — onchain autopsies for dead Solana tokens"; };
  }, [a]);
  if (err) return <Oops msg={/404/.test(err) ? "CoinGecko has no onchain record of this token on Solana. Double-check the address." : err} onHome={onBack} />;
  if (!a) return <Digging big />;
  return <AutopsyView a={a} onBack={onBack} backLabel={backLabel} />;
}

function AutopsyView({ a, onBack, backLabel }: { a: Autopsy; onBack: () => void; backLabel: string }) {
  const main = a.causes[0];
  const dead = a.status === "dead";
  const cert: Cert = {
    a: a.address, n: a.name, s: a.symbol, b: a.born, d: a.diedAt, l: a.lifespanDays,
    h: a.lifespanHours === null ? null : Math.round(a.lifespanHours * 100) / 100,
    c: main?.title ?? "Undetermined", p: a.drawdownPct === null ? null : Math.round(a.drawdownPct * 10) / 10,
  };
  const life = lifeText(cert);

  const share = (asset?: string) => {
    const url = `${window.location.origin}/?token=${a.address}`;
    const text = asset
      ? `🪦 I just buried $${a.symbol} onchain.\n\nLived ${life}. Cause of death: ${main?.title.toLowerCase()}.\nThe tombstone is an NFT on Solana now.\n\nAutopsy from onchain data by @coingecko_api 👇`
      : `🪦 R.I.P. $${a.symbol}\n\nLived ${life}.\nCause of death: ${main?.title.toLowerCase()}.\n\nAutopsy from onchain data by @coingecko_api 👇`;
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank", "noopener");
  };


  const vitals: { k: string; v: string; s?: string; c: string }[] = [
    { k: "From peak", v: a.drawdownPct === null ? "—" : `${a.drawdownPct.toFixed(2)}%`, s: a.priceNow !== null ? `now ${price(a.priceNow)}` : undefined, c: "bg-orange" },
    { k: "Liquidity left", v: usd(a.reserveUsd), s: "across all pools", c: "bg-cyan" },
    { k: "24h volume", v: usd(a.volume24hUsd), s: (a.volume24hUsd ?? 0) < 10 ? "flatlined" : "still twitching", c: "bg-white" },
    { k: "Holders", v: a.holdersPeak !== null ? `${a.holdersPeak.toLocaleString("en-US")} → ${a.holdersNow?.toLocaleString("en-US")}` : "—", s: a.holdersPeak ? `peak → now (${Math.round(((a.holdersNow ?? 0) / a.holdersPeak - 1) * 100)}%)` : undefined, c: "bg-white" },
    { k: "Top 10 wallets own", v: a.top10Pct === null ? "—" : `${a.top10Pct.toFixed(1)}%`, s: "pool accounts excluded", c: "bg-purple" },
    { k: "Liquidity pulled", v: a.liquidityRemovedUsd === null ? "n/a" : a.liquidityRemovedUsd < 1 ? "none found" : usd(a.liquidityRemovedUsd), s: a.liquidityRemovedUsd === null ? "not tracked on this DEX" : "in remove events", c: "bg-pink" },
  ];


  return (
    <div className="space-y-6">
      <Button variant="neutral" size="sm" onClick={onBack}>← {backLabel}</Button>

      <Card className="relative overflow-hidden bg-secondary-background p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {a.imageUrl ? (
            <img src={a.imageUrl} alt="" className="h-24 w-24 flex-none rounded-full border-2 border-border object-cover grayscale shadow-shadow" />
          ) : (
            <div className="grid h-24 w-24 flex-none place-items-center rounded-full border-2 border-border bg-purple text-5xl shadow-shadow">👻</div>
          )}
          <div className="min-w-0">
            <Badge className={dead ? "bg-red text-white" : a.status === "critical" ? "bg-orange" : "bg-main"}>
              {dead ? "DECEASED" : a.status === "critical" ? "IN THE ICU" : "STILL ALIVE"}
            </Badge>
            <h2 className="mt-2 break-words text-5xl leading-none sm:text-6xl">${a.symbol}</h2>
            <p className="text-lg">{a.name}</p>
            <a href={gtToken(a.address)} target="_blank" rel="noreferrer" title="Open on GeckoTerminal" className="break-all font-mono text-xs underline">{a.address}</a>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={gtToken(a.address)} target="_blank" rel="noreferrer"><Badge className="bg-main hover:-translate-y-0.5 transition-transform">🦎 GeckoTerminal ↗</Badge></a>
              {a.coingeckoId && <a href={cgCoin(a.coingeckoId)} target="_blank" rel="noreferrer"><Badge className="bg-cyan hover:-translate-y-0.5 transition-transform">CoinGecko page ↗</Badge></a>}
              {a.topPool && <a href={gtPool(a.topPool.address)} target="_blank" rel="noreferrer"><Badge className="bg-white hover:-translate-y-0.5 transition-transform">Main pool: {a.topPool.name}{a.poolDex ? ` · ${dexName(a.poolDex)}` : ""} ↗</Badge></a>}
            </div>
          </div>
          <div className="flex flex-none flex-col items-start gap-3 sm:ml-auto sm:items-end">
            {dead && <div className="pointer-events-none rounded-base border-4 border-red px-4 py-0.5 font-display text-4xl text-red animate-stamp">R.I.P.</div>}
            <div className="rotate-2 rounded-base border-2 border-border bg-purple px-4 py-2 text-center shadow-shadow">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest">Lived</p>
              <p className="font-display text-3xl leading-none">{life}</p>
            </div>
          </div>
        </div>
      </Card>

      <Card className={cn("p-6 sm:p-8", dead ? "bg-red text-white" : a.status === "critical" ? "bg-orange" : "bg-main")}>
        <p className="font-mono text-xs uppercase tracking-widest">{dead ? "Cause of death" : a.status === "critical" ? "Diagnosis (not dead yet)" : "Health check"}</p>
        <h3 className="mt-1 text-5xl leading-none sm:text-6xl">{main?.title}</h3>
        <p className="mt-3 text-lg">{main?.detail}</p>
        {dead && <p className="mt-4 inline-block rounded-base border-2 border-border bg-white px-3 py-1 font-bold italic text-foreground shadow-shadow">“{EPITAPHS[main?.code ?? "unknown"] ?? EPITAPHS.unknown}”</p>}
        {a.biggestRemoveTx && main?.code === "liquidity" && (
          <p className="mt-4 text-sm"><a className="font-bold underline" href={`https://solscan.io/tx/${a.biggestRemoveTx}`} target="_blank" rel="noreferrer">See the removal transaction onchain ↗</a></p>
        )}
      </Card>

      <Timeline a={a} />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {vitals.map((v) => (
          <Card key={v.k} className={cn("p-4", v.c)}>
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest">{v.k}</p>
            <p className="mt-1 font-display text-xl leading-tight sm:text-2xl">{v.v}</p>
            {v.s && <p className="text-xs">{v.s}</p>}
          </Card>
        ))}
      </div>

      <MoneyStory a={a} />

      <Card className="bg-secondary-background p-4 sm:p-6">
        <h3 className="mb-2 text-3xl">The last heartbeat</h3>
        <CandleChart candles={a.candles} supply={a.supply} peakAt={a.peakAt} diedAt={a.diedAt} removeAt={a.biggestRemoveAt}
          dropPct={dead ? a.drawdownPct : null} timeframe={a.timeframe === "minute" ? "minute" : a.timeframe === "hour" ? "hourly" : "daily"} />
      </Card>

      {a.causes.length > 1 && (
        <Card className="bg-cyan p-6">
          <h3 className="text-3xl">Also in the report</h3>
          <ul className="mt-2 space-y-2">
            {a.causes.slice(1).map((c) => <li key={c.code}>🔍 <b>{c.title}.</b> {c.detail}</li>)}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Obituary a={a} life={life} />
        <Forensics a={a} />
      </div>

      {a.status === "alive" ? (
        <Card className="bg-main p-6 text-center sm:p-8">
          <p className="text-5xl">🫀</p>
          <h3 className="mt-2 text-4xl">Still breathing</h3>
          <p className="mt-1">Plenty of liquidity and trading. No tombstone for this one. Check back never, hopefully.</p>
        </Card>
      ) : (
        <Bury a={a} cert={cert} onShare={share} />
      )}

      <details className="rounded-base border-2 border-border bg-secondary-background p-4 text-sm shadow-shadow">
        <summary className="cursor-pointer font-bold">🧪 Under the hood: this autopsy used {a.sources.length} CoinGecko API endpoints</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b-2 border-border"><th className="py-1 pr-4">Endpoint</th><th className="py-1">What it gave the autopsy</th></tr></thead>
            <tbody>{a.sources.map((x) => <tr key={x.endpoint} className="border-b border-border/20"><td className="py-1.5 pr-4 font-mono">GET {x.endpoint}</td><td className="py-1.5">{x.usedFor}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-3">
          Dead = under $1K of liquidity left or under $10 traded in 24h. Time of death is the largest single liquidity removal when there is one, else the first candle closing 90% below the peak, else the last real trade.
          Pool and program accounts are left out of holder concentration. Candles under $25 of volume are ignored so dust trades can't fake a peak.
          These are readings of the data, not judgments about anyone.
        </p>
      </details>
    </div>
  );
}

/* ───────────────────────────── Bury (mint) ───────────────────────────── */

function boom() {
  const shapes = ["🪦", "👻", "💀", "⚰️"].map((t) => confetti.shapeFromText({ text: t, scalar: 2.2 }));
  const fire = (x: number) => confetti({ shapes, scalar: 2.2, particleCount: 40, spread: 80, origin: { x, y: 0.7 }, ticks: 220 });
  fire(0.25); fire(0.75); setTimeout(() => fire(0.5), 250);
}

function Bury({ a, cert, onShare }: { a: Autopsy; cert: Cert; onShare: (asset?: string) => void }) {
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [state, setState] = useState<{ s: "idle" | "connecting" | "busy" | "done" | "error"; msg?: string; sig?: string; asset?: string }>({ s: "idle" });
  const pending = useRef(false);

  const run = useCallback(async () => {
    setState({ s: "busy", msg: "Approve the transaction in your wallet…" });
    try {
      const r = await mintTombstone(wallet, cert);
      setState({ s: "done", sig: r.signature, asset: r.asset });
      boom();
    } catch (e: any) {
      const m = String(e?.message ?? "Mint failed");
      setState({ s: "error", msg: /reject|denied|cancel/i.test(m) ? "You cancelled it. The body can wait." : m });
    }
  }, [wallet, cert]);

  // The wallet is only asked for at this moment: click → pick wallet → mint continues.
  useEffect(() => {
    if (pending.current && wallet.connected && wallet.publicKey) { pending.current = false; run(); }
  }, [wallet.connected, wallet.publicKey, run]);

  const [dl, setDl] = useState<"idle" | "busy" | "err">("idle");
  const download = async () => {
    setDl("busy");
    const file = `rip-${a.symbol.replace(/[^A-Za-z0-9_-]/g, "") || "token"}.png`;
    try {
      const r = await fetch(`/api/tombpng?d=${encodeCert(cert)}`);
      if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/png")) throw new Error("no png");
      const href = URL.createObjectURL(await r.blob());
      const el = document.createElement("a");
      el.href = href; el.download = file; document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(href), 5000);
      setDl("idle");
    } catch {
      setDl("err");
    }
  };

  const bury = () => {
    if (wallet.connected) return run();
    pending.current = true;
    setState({ s: "connecting", msg: "Pick a Solana wallet to sign the burial…" });
    setVisible(true);
  };

  return (
    <Card className="grid gap-6 bg-main p-6 sm:p-8 md:grid-cols-[260px_1fr] md:items-center">
      <img className="w-full rotate-[-2deg] rounded-base border-2 border-border shadow-big" alt={`Tombstone for $${a.symbol}`} src={`/api/tomb?v=5&d=${encodeCert(cert)}`} />
      <div>
        <h3 className="text-5xl leading-none">{a.status === "dead" ? "Bury it properly" : "Reserve a plot"}</h3>
        <p className="mt-3 text-lg">
          {a.status === "dead"
            ? "Mint this death certificate as an NFT on Solana. It's frozen the moment you mint: a little monument to the bag you held."
            : "Not dead yet, but you can pre-book its tombstone as an NFT on Solana. Frozen the moment you mint."}
        </p>
        <p className="mt-1 text-sm">Costs a Solana network fee plus a small rent deposit (well under 0.01 SOL). Totally optional.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button size="lg" variant="dark" className="font-display text-xl" onClick={bury} disabled={state.s === "busy" || state.s === "done"}>
            {state.s === "busy" ? "Burying… ⛏️" : state.s === "done" ? "Buried ✓" : a.status === "dead" ? "Mint tombstone 🪦" : "Pre-mint tombstone 🪦"}
          </Button>
          <Button size="lg" variant="pink" className="font-display text-xl" onClick={() => onShare()}>Share on X 𝕏</Button>
          <Button size="lg" variant="neutral" className="font-display text-xl" onClick={download} disabled={dl === "busy"}>{dl === "busy" ? "Preparing…" : "Download PNG ⬇"}</Button>
        </div>
        {dl === "err" && <p className="mt-2 text-sm font-bold text-red">Couldn't prepare the PNG. Try again in a moment, or right-click the tombstone and save it.</p>}
        {state.msg && state.s !== "done" && <p className={cn("mt-3 font-bold", state.s === "error" && "text-red")}>{state.msg}</p>}
        {state.s === "done" && (
          <div className="mt-4 rounded-base border-2 border-border bg-white p-4 shadow-shadow">
            <p className="font-display text-2xl">Rest in peace, ${a.symbol}. 🕯️</p>
            <p className="text-sm">Your tombstone is an NFT in your wallet now. Download the image to share it, or show off the burial.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={download} disabled={dl === "busy"}>{dl === "busy" ? "Preparing…" : "Download PNG ⬇"}</Button>
              <Button size="sm" variant="pink" onClick={() => onShare(state.asset)}>Post my burial on X 𝕏</Button>
              <a href={`https://core.metaplex.com/explorer/${state.asset}`} target="_blank" rel="noreferrer"><Button size="sm" variant="neutral">View NFT ↗</Button></a>
              <a href={`https://solscan.io/tx/${state.sig}`} target="_blank" rel="noreferrer"><Button size="sm" variant="neutral">Transaction ↗</Button></a>
            </div>
            <p className="mt-2 text-xs opacity-70">Tip: X can't attach images from a link. Download the PNG and add it to your post.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ───────────────────────────── Timeline ───────────────────────────── */

function Timeline({ a }: { a: Autopsy }) {
  const now = Math.floor(Date.now() / 1000);
  const steps = [
    { k: "Born", t: a.born, e: "🐣", c: "bg-cyan" },
    { k: "Peaked", t: a.peakAt, e: "🚀", c: "bg-main", s: price(a.peakPrice) },
    ...(a.diedAt ? [{ k: "Died", t: a.diedAt, e: "💀", c: "bg-red text-white" }] : []),
    { k: a.diedAt ? "Today" : "Now", t: now, e: a.diedAt ? "🪦" : "🫀", c: "bg-white" },
  ].filter((x) => x.t) as { k: string; t: number; e: string; c: string; s?: string }[];
  const gapLabel = (i: number) => {
    const d = steps[i + 1].t - steps[i].t;
    const next = steps[i + 1].k;
    if (next === "Peaked") return d < 60 ? "peaked at launch" : `+${dur(d)} to the top`;
    if (next === "Died") return `+${dur(d)} to zero`;
    return a.diedAt ? `buried ${dur(d)} ago` : `${dur(d)} since peak`;
  };
  return (
    <Card className="bg-secondary-background p-5 sm:p-6">
      <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
        {steps.map((st, i) => (
          <div key={st.k} className="contents">
            <div className={cn("flex-1 rounded-base border-2 border-border p-3 shadow-shadow", st.c)}>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest">{st.e} {st.k}</p>
              <p className="font-display text-lg leading-tight">{when(st.t)}</p>
              {st.s && <p className="text-xs">{st.s}</p>}
            </div>
            {i < steps.length - 1 && (
              <div className="flex flex-none items-center justify-center gap-1 px-1 md:flex-col md:px-0">
                <span className="whitespace-nowrap rounded-base border-2 border-border bg-foreground px-2 py-0.5 font-mono text-[11px] font-bold text-main">{gapLabel(i)}</span>
                <span className="font-display text-2xl leading-none"><span className="hidden md:inline">→</span><span className="md:hidden">↓</span></span>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ───────────────────────────── Obituary ───────────────────────────── */

function Obituary({ a, life }: { a: Autopsy; life: string }) {
  const day = (t: number | null) => (t ? new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "an unknown date");
  const hm = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(11, 16) + " UTC" : "");
  const main = a.causes[0];
  const peakIn = a.born && a.peakAt ? dur(a.peakAt - a.born) : null;
  const parts: string[] = [];
  parts.push(`${a.name} ($${a.symbol}) was born on ${dexName(a.poolDex) ?? "Solana"} on ${day(a.born)}${a.born ? ` at ${hm(a.born)}` : ""}.`);
  if (peakIn) parts.push(`It reached its peak ${peakIn === "0m" ? "almost immediately" : `${peakIn} later`}${a.peakPrice ? `, at ${price(a.peakPrice)}` : ""}.`);
  if (a.status === "dead") {
    parts.push(a.diedAt ? `It passed away on ${day(a.diedAt)}, after ${life}, of ${CAUSE_PHRASE[main?.code ?? "unknown"] ?? main?.title.toLowerCase()}.` : `It flatlined after ${life}.`);
    if (a.holdersNow !== null) parts.push(`It is survived by ${a.holdersNow.toLocaleString("en-US")} holder${a.holdersNow === 1 ? "" : "s"}${a.holdersPeak ? `, down from ${a.holdersPeak.toLocaleString("en-US")}` : ""}.`);
    parts.push((a.volume24hUsd ?? 0) < 10 ? "In lieu of flowers, nobody is trading it." : "A few traders still visit the grave.");
  } else {
    parts.push(`It is ${a.status === "critical" ? "in critical condition" : "alive"}, with ${usd(a.reserveUsd)} of liquidity and ${usd(a.volume24hUsd)} traded in the last 24h.`);
  }
  return (
    <Card className="bg-[#fffbea] p-6">
      <p className="font-mono text-xs font-bold uppercase tracking-widest">📰 {a.status === "dead" ? "Obituary" : "Medical chart"}</p>
      <p className="mt-2 font-serif text-lg italic leading-relaxed" style={{ fontFamily: "Georgia, serif" }}>{parts.join(" ")}</p>
      <p className="mt-3 text-xs opacity-70">Written automatically from CoinGecko onchain data.</p>
    </Card>
  );
}

/* ───────────────────────────── Forensics ───────────────────────────── */

function Forensics({ a }: { a: Autopsy }) {
  const yesNo = (v: string | null) => (v === "no" ? "renounced ✓" : v === "yes" ? "still active ⚠️" : "unknown");
  const score = a.gtScore;
  const details = a.gtScoreDetails ?? {};
  return (
    <Card className="bg-cyan p-6">
      <p className="font-mono text-xs font-bold uppercase tracking-widest">🔬 Forensics</p>
      {score !== null && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between">
            <span className="font-bold">GeckoTerminal Score {a.gtVerified ? "· verified" : ""}</span>
            <span className="font-display text-3xl">{Math.round(score)}<span className="text-base">/100</span></span>
          </div>
          <div className="mt-1 h-4 w-full overflow-hidden rounded-base border-2 border-border bg-white">
            <div className={cn("h-full", score >= 70 ? "bg-main" : score >= 40 ? "bg-orange" : "bg-red")} style={{ width: `${Math.max(3, Math.min(100, score))}%` }} />
          </div>
          {Object.keys(details).length > 0 && (
            <p className="mt-1 font-mono text-[11px]">{Object.entries(details).map(([k, v]) => `${k} ${Math.round(Number(v))}`).join(" · ")}</p>
          )}
        </div>
      )}
      <ul className="mt-4 space-y-1.5 text-sm">
        <li><b>Mint authority:</b> {yesNo(a.mintAuthority)}</li>
        <li><b>Freeze authority:</b> {yesNo(a.freezeAuthority)}</li>
        {a.devAddress && (
          <li>
            <b>Developer wallet:</b>{" "}
            <a className="font-mono underline" href={`https://solscan.io/account/${a.devAddress}`} target="_blank" rel="noreferrer">{short(a.devAddress)}</a>
            {a.devHoldingPct !== null && <> · holds {a.devHoldingPct.toFixed(1)}%</>}
          </li>
        )}
        {a.biggestRemoveFrom && (
          <li>
            <b>Biggest removal signed by:</b>{" "}
            <a className="font-mono underline" href={`https://solscan.io/account/${a.biggestRemoveFrom}`} target="_blank" rel="noreferrer">{short(a.biggestRemoveFrom)}</a>
            {a.removedByDev && <Badge className="ml-2 bg-red text-white">same as developer wallet</Badge>}
          </li>
        )}
      </ul>
      <p className="mt-3 text-xs opacity-70">From CoinGecko Token Info and Liquidity Events. Facts from the chain, not accusations.</p>
    </Card>
  );
}

/* ───────────────────────────── The story in numbers ───────────────────────────── */

function MoneyStory({ a }: { a: Autopsy }) {
  const { mcapStart: s0, mcapPeak: pk, mcapNow: now } = a;
  if (!pk) return null;
  const pct = (from: number | null, to: number | null) => (from && to !== null ? ((to / from - 1) * 100) : null);
  const up = pct(s0, pk), down = pct(pk, now);
  // CoinGecko's history may start after the token was born: then it's the first *recorded* mcap.
  const firstAt = a.candles?.[0]?.[0] ?? null;
  const isLaunch = !!(a.born && firstAt && firstAt - a.born < 2 * 86400);
  const startAt = isLaunch ? a.born : firstAt;
  const tUp = startAt && a.peakAt ? dur(a.peakAt - startAt) : null;
  const tDown = a.peakAt && a.diedAt ? dur(a.diedAt - a.peakAt) : null;
  // Highest price was the very first one: say so instead of "launched at X, hit X".
  const peakAtStart = !!(s0 && pk <= s0 * 1.005);
  const fmtPct = (p: number | null) => (p === null ? "" : p <= -99.95 ? "-100%" : `${p >= 0 ? "+" : ""}${Math.abs(p) >= 100 ? Math.round(p).toLocaleString("en-US") : p.toFixed(1)}%`);
  const block = (k: string, v: number | null, c: string, sub?: string) => (
    <div className={cn("flex-1 rounded-base border-2 border-border p-4 text-center shadow-shadow", c)}>
      <p className="font-mono text-[11px] font-bold uppercase tracking-widest">{k}</p>
      <p className="font-display text-3xl leading-tight sm:text-4xl">{v === null ? "—" : fmtMoney(v)}</p>
      {sub && <p className="text-xs">{sub}</p>}
    </div>
  );
  const arrow = (label: string, sub: string | null, good: boolean) => (
    <div className="flex flex-none flex-col items-center justify-center px-1 py-1">
      <span className={cn("rounded-base border-2 border-border px-2 py-0.5 font-mono text-sm font-bold", good ? "bg-[#16c784] text-white" : "bg-[#ea3943] text-white")}>{label}</span>
      {sub && <span className="mt-1 font-mono text-[11px] font-bold">in {sub}</span>}
      <span className="font-display text-3xl leading-none"><span className="hidden md:inline">→</span><span className="md:hidden">↓</span></span>
    </div>
  );
  const stats = [
    a.lifeVolumeUsd !== null ? { k: "Traded over its life", v: fmtMoney(a.lifeVolumeUsd) } : null,
    a.biggestGreen ? { k: "Biggest green candle", v: `+${a.biggestGreen.pct.toFixed(0)}%`, s: when(a.biggestGreen.at) } : null,
    a.biggestRed ? { k: "Biggest red candle", v: `${a.biggestRed.pct.toFixed(0)}%`, s: when(a.biggestRed.at) } : null,
    a.mcapAtDeath && a.diedAt ? { k: "Mcap right before death", v: fmtMoney(a.mcapAtDeath), s: "last real candle" } : null,
  ].filter(Boolean) as { k: string; v: string; s?: string }[];

  return (
    <Card className="bg-secondary-background p-5 sm:p-6">
      <h3 className="text-3xl">The story in numbers</h3>
      <p className="mt-1 text-lg">
        <b>${a.symbol}</b> {peakAtStart
          ? <>{isLaunch ? "launched" : "started its recorded history"} at <b>{fmtMoney(pk)}</b> market cap and never went higher</>
          : <>{s0 ? (isLaunch ? <>launched at <b>{fmtMoney(s0)}</b> market cap, </> : <>was at <b>{fmtMoney(s0)}</b> market cap when CoinGecko's price history starts ({when(firstAt)}), </>) : null}
        hit <b>{fmtMoney(pk)}</b>{tUp ? <> {tUp === "0m" ? "almost instantly" : <>after <b>{tUp}</b></>}</> : null}</>}
        {a.status === "dead" && now !== null ? <>, then fell to <b>{fmtMoney(now)}</b>{tDown ? <> — the fall took <b>{tDown}</b></> : null}.</> : now !== null ? <> and sits at <b>{fmtMoney(now)}</b> today.</> : "."}
      </p>
      <div className="mt-4 flex flex-col items-stretch gap-1 md:flex-row md:items-center">
        {s0 !== null && !peakAtStart && <>{block(isLaunch ? "Launch mcap" : "First recorded mcap", s0, "bg-cyan", when(startAt))}{arrow(fmtPct(up), tUp, (up ?? 0) >= 0)}</>}
        {block(peakAtStart ? (isLaunch ? "Launch = peak mcap" : "Peak mcap (first recorded)") : "Peak mcap", pk, "bg-main", when(peakAtStart ? startAt : a.peakAt))}
        {now !== null && <>{arrow(fmtPct(down), a.status === "dead" ? tDown : a.peakAt ? dur(Date.now() / 1000 - a.peakAt) : null, (down ?? 0) >= 0)}{block(a.status === "dead" ? "Mcap now" : "Mcap today", now, a.status === "dead" ? "bg-red text-white" : "bg-orange")}</>}
      </div>
      {stats.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((st) => (
            <div key={st.k} className="rounded-base border-2 border-border bg-[#fffbea] p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest">{st.k}</p>
              <p className="font-display text-xl">{st.v}</p>
              {st.s && <p className="text-[11px]">{st.s}</p>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs opacity-70">Market cap = price × total supply ({a.supply ? a.supply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "?"} tokens), from CoinGecko onchain data.</p>
    </Card>
  );
}
