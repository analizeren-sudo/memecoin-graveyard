import React, { useEffect, useState } from "react";
import { Card } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { cn } from "./lib/utils";

type Tok = { token: string; symbol: string; name: string; image: string | null; status: string; cause: string; peak_mcap: number | null; lived_h: number | null; autopsies?: number; last_ts?: number };
type StatsData = {
  enabled: boolean; since: number; updatedAt: number;
  wallets: { wallets: number; scans: number; tokens: number; dead: number; icu: number; spent: number };
  graves: { graves: number; dead: number };
  tokens: { tokens: number; autopsies: number; dead: number; evaporated: number; avg_lived_h: number | null };
  mints: number;
  causes: { cause: string; n: number }[];
  top: Tok[]; recent: Tok[];
  recentMints: { asset: string; token: string; symbol: string; ts: number }[];
  activity: { d: number; kind: string; n: number }[];
};

const CAUSE: Record<string, [string, string]> = {
  liquidity: ["💧 Liquidity removed", "bg-red"], crash: ["📉 Sudden crash", "bg-orange"], exodus: ["🏃 Holder exodus", "bg-purple"],
  concentration: ["🐋 Concentrated supply", "bg-cyan"], bleed: ["🩸 Slow bleed", "bg-pink"], silence: ["🔇 No pulse", "bg-main"], unknown: ["❓ Undetermined", "bg-white"],
};
const usd = (n: number | null | undefined) =>
  !n ? "$0" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
const int = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US");
const life = (h: number | null | undefined) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${Math.floor(h)}h ${Math.round((h % 1) * 60)}m` : `${Math.round(h / 24)}d`);
const day = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const ago = (ts: number) => {
  const s = Math.max(0, Date.now() / 1000 - ts);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};

/** Counts up to the value once when it first appears or changes. */
function useCount(target: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const from = v, t0 = performance.now(), D = 900;
    let raf = 0;
    const step = (t: number) => {
      const x = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - x, 3);
      setV(from + (target - from) * e);
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return v;
}

function Tile({ label, value, fmt, sub, className, rot = 0 }: { label: string; value: number; fmt: (n: number) => string; sub?: string; className?: string; rot?: number }) {
  const v = useCount(value);
  return (
    <Card className={cn("p-5", className)} style={{ transform: `rotate(${rot}deg)` }}>
      <div className="font-mono text-xs font-bold uppercase tracking-[0.2em]">{label}</div>
      <div className="mt-2 font-display text-5xl leading-none sm:text-6xl">{fmt(v)}</div>
      {sub && <div className="mt-2 text-sm font-bold opacity-80">{sub}</div>}
    </Card>
  );
}

function Logo({ t }: { t: { image: string | null; symbol: string } }) {
  return t.image
    ? <img src={t.image} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-border bg-white object-cover grayscale" loading="lazy" />
    : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-border bg-white text-xl">🪦</span>;
}

function Activity({ rows, since }: { rows: StatsData["activity"]; since: number }) {
  const D = 86400, today = Math.floor(Date.now() / 1000 / D) * D;
  const start = Math.max(today - 13 * D, Math.floor(since / D) * D);
  const days: { d: number; scan: number; autopsy: number; mint: number }[] = [];
  for (let d = start; d <= today; d += D) days.push({ d, scan: 0, autopsy: 0, mint: 0 });
  for (const r of rows) { const x = days.find((y) => y.d === r.d); if (x && (r.kind === "scan" || r.kind === "autopsy" || r.kind === "mint")) x[r.kind] += r.n; }
  const max = Math.max(1, ...days.map((x) => x.scan + x.autopsy + x.mint));
  const W = 100 / Math.max(days.length, 7);
  return (
    <div>
      <div className="flex h-48 items-end gap-2 border-b-2 border-border">
        {days.map((x) => (
          <div key={x.d} className="flex h-full flex-col justify-end" style={{ width: `${W}%` }} title={`${day(x.d)}: ${x.scan} wallets, ${x.autopsy} autopsies, ${x.mint} mints`}>
            <div className="mb-1 text-center font-mono text-[11px] font-bold">{x.scan + x.autopsy + x.mint || ""}</div>
            {x.mint > 0 && <div className="border-2 border-b-0 border-border bg-pink" style={{ height: `${(x.mint / max) * 82}%` }} />}
            {x.autopsy > 0 && <div className="border-2 border-b-0 border-border bg-cyan" style={{ height: `${(x.autopsy / max) * 82}%` }} />}
            {x.scan > 0 && <div className="border-2 border-b-0 border-border bg-main" style={{ height: `${(x.scan / max) * 82}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {days.map((x) => <div key={x.d} className="text-center font-mono text-[10px]" style={{ width: `${W}%` }}>{day(x.d)}</div>)}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs font-bold">
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 border-2 border-border bg-main" /> wallet scans</span>
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 border-2 border-border bg-cyan" /> autopsies</span>
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 border-2 border-border bg-pink" /> tombstones minted</span>
      </div>
    </div>
  );
}

function Login({ onIn }: { onIn: () => void }) {
  const [user, setUser] = useState(""), [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ user, pass }) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Login failed");
      setPass(""); onIn();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-md py-10">
      <Card className="bg-white p-8">
        <div className="text-5xl">🔐</div>
        <h1 className="mt-3 font-display text-5xl leading-none">Caretaker's office</h1>
        <p className="mt-2 text-sm font-bold">Staff only.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <input className="h-12 w-full rounded-base border-2 border-border bg-background px-4 font-bold outline-none focus:shadow-shadow" placeholder="Username" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} />
          <input className="h-12 w-full rounded-base border-2 border-border bg-background px-4 font-bold outline-none focus:shadow-shadow" placeholder="Password" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
          {err && <p className="font-bold text-red">{err}</p>}
          <Button type="submit" size="lg" variant="dark" className="w-full font-display text-xl" disabled={busy || !user || !pass}>{busy ? "Checking…" : "Enter 🪦"}</Button>
        </form>
      </Card>
    </div>
  );
}

export function StatsPage({ onToken }: { onToken: (t: string) => void }) {
  const [s, setS] = useState<StatsData | null>(null);
  const [err, setErr] = useState(false);
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/admin/stats", { credentials: "same-origin" })
      .then((r) => { if (r.status === 401) { if (alive) setAuth("out"); throw new Error("out"); } return r.json() as Promise<StatsData>; })
      .then((j) => { if (alive) { setS(j); setErr(false); setAuth("in"); } })
      .catch((e) => alive && e.message !== "out" && setErr(true));
    load();
    const id = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, [tick]);
  const logout = async () => { await fetch("/api/admin/logout", { method: "POST" }).catch(() => undefined); setS(null); setAuth("out"); };

  if (auth === "out") return <Login onIn={() => { setAuth("checking"); setTick((x) => x + 1); }} />;
  if (err && !s) return <Card className="bg-red p-8 text-white"><h2 className="font-display text-4xl">The census office is closed.</h2><p className="mt-2">Couldn't load the stats. Try again in a moment.</p></Card>;
  if (!s) return <div className="py-24 text-center font-display text-4xl">Counting the graves… ⛏️</div>;
  if (!s.enabled) return <Card className="p-8"><h2 className="font-display text-4xl">Stats are warming up.</h2><p className="mt-2">The census database isn't connected yet.</p></Card>;

  const causeTotal = s.causes.reduce((a, c) => a + c.n, 0);
  const empty = !s.wallets.scans && !s.tokens.autopsies;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap gap-2"><Badge className="bg-foreground text-main">🔒 PRIVATE · only you can see this</Badge><Badge className="bg-white">📊 live · refreshes every 30s</Badge></div>
          <h1 className="mt-3 font-display text-6xl leading-none sm:text-7xl">The Graveyard <span className="inline-block -rotate-2 rounded-base border-2 border-border bg-main px-3 shadow-shadow">Census</span></h1>
          <p className="mt-3 text-lg font-bold">Every wallet dug up and every autopsy performed on Memecoin Graveyard, counted since {day(s.since)}.</p>
        </div>
        <div className="flex flex-col items-end gap-2"><Button size="sm" variant="neutral" onClick={logout}>Log out</Button><span className="font-mono text-xs">updated {ago(s.updatedAt)}</span></div>
      </div>

      {empty && (
        <Card className="bg-white p-6"><p className="font-display text-3xl">No bodies yet. Be the first. 🪦</p><p className="mt-1">Paste a wallet on the home page and the counters start moving.</p></Card>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Wallets dug up" value={s.wallets.wallets} fmt={(n) => int(Math.round(n))} sub={`${int(s.wallets.scans)} scans in total`} className="bg-main" rot={-1} />
        <Tile label="Autopsies performed" value={s.tokens.autopsies} fmt={(n) => int(Math.round(n))} sub={`on ${int(s.tokens.tokens)} different tokens`} className="bg-cyan" rot={1} />
        <Tile label="Dead coins found" value={s.graves.dead} fmt={(n) => int(Math.round(n))} sub={`+ ${int(s.graves.graves - s.graves.dead)} more in the ICU`} className="bg-red text-white" rot={-1} />
        <Tile label="Tombstones minted" value={s.mints} fmt={(n) => int(Math.round(n))} sub="buried on Solana" className="bg-pink" rot={1} />
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <Tile label="Spent on coins now dead" value={s.wallets.spent} fmt={usd} sub="what scanned wallets paid for tokens that later died" className="bg-white" />
        <Tile label="Market cap evaporated" value={s.tokens.evaporated} fmt={usd} sub="peak → now, across autopsied dead tokens" className="bg-orange" />
        <Tile label="Average life" value={s.tokens.avg_lived_h ?? 0} fmt={(n) => (s.tokens.avg_lived_h == null ? "—" : life(n))} sub="of an autopsied dead token" className="bg-purple" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="bg-white p-6">
          <h2 className="font-display text-3xl">Activity, last 14 days</h2>
          <div className="mt-4"><Activity rows={s.activity} since={s.since} /></div>
        </Card>
        <Card className="bg-white p-6">
          <h2 className="font-display text-3xl">Causes of death</h2>
          <p className="text-sm">Primary cause, across autopsied dead tokens</p>
          <div className="mt-4 space-y-3">
            {s.causes.length === 0 && <p className="font-bold">No dead tokens autopsied yet.</p>}
            {s.causes.map((c) => {
              const [label, bg] = CAUSE[c.cause] ?? CAUSE.unknown;
              const pct = (c.n / causeTotal) * 100;
              return (
                <div key={c.cause}>
                  <div className="flex justify-between text-sm font-bold"><span>{label}</span><span className="font-mono">{c.n} · {pct.toFixed(0)}%</span></div>
                  <div className="mt-1 h-6 rounded-base border-2 border-border bg-background"><div className={cn("h-full rounded-[6px] border-r-2 border-border", bg)} style={{ width: `${Math.max(pct, 3)}%` }} /></div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="bg-white p-6">
          <h2 className="font-display text-3xl">Most autopsied</h2>
          <ol className="mt-4 space-y-2">
            {s.top.length === 0 && <li className="font-bold">Nothing yet.</li>}
            {s.top.map((t, i) => (
              <li key={t.token}>
                <button onClick={() => onToken(t.token)} className="flex w-full items-center gap-3 rounded-base border-2 border-border bg-background p-2 text-left shadow-shadow transition hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none">
                  <span className="w-6 font-display text-xl">{i + 1}</span><Logo t={t} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-display text-xl">${t.symbol}</span><span className="block truncate text-xs">{t.status === "dead" ? "💀 dead" : t.status === "critical" ? "🚑 ICU" : "🫀 alive"} · {CAUSE[t.cause]?.[0] ?? "—"}</span></span>
                  <Badge className="bg-cyan">{t.autopsies}×</Badge>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="bg-white p-6">
          <h2 className="font-display text-3xl">Fresh graves</h2>
          <ol className="mt-4 space-y-2">
            {s.recent.length === 0 && <li className="font-bold">Nothing yet.</li>}
            {s.recent.map((t) => (
              <li key={t.token}>
                <button onClick={() => onToken(t.token)} className="flex w-full items-center gap-3 rounded-base border-2 border-border bg-background p-2 text-left shadow-shadow transition hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none">
                  <Logo t={t} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-display text-xl">${t.symbol}</span><span className="block truncate text-xs">peak {usd(t.peak_mcap)} · lived {life(t.lived_h)}</span></span>
                  <span className="font-mono text-xs">{t.last_ts ? ago(t.last_ts) : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="bg-white p-6">
          <h2 className="font-display text-3xl">Recent burials</h2>
          <p className="text-sm">Tombstone NFTs, verified onchain</p>
          <ol className="mt-4 space-y-2">
            {s.recentMints.length === 0 && <li className="font-bold">No tombstones yet.</li>}
            {s.recentMints.map((m) => (
              <li key={m.asset}>
                <a href={`https://core.metaplex.com/explorer/${m.asset}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-base border-2 border-border bg-pink p-2 shadow-shadow transition hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none">
                  <span className="text-2xl">🪦</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-display text-xl">RIP ${m.symbol}</span><span className="block truncate font-mono text-xs">{m.asset.slice(0, 4)}…{m.asset.slice(-4)}</span></span>
                  <span className="font-mono text-xs">{ago(m.ts)}</span>
                </a>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4 bg-foreground p-6 text-background">
        <p className="max-w-2xl text-sm">
          Aggregates only. Wallet addresses are never stored: each one is kept as a salted one-way hash, just so a wallet scanned twice is counted once.
          Token data comes from the CoinGecko API at the time of each autopsy. Tombstones are counted only after the NFT is read back from Solana.
        </p>
        <Button variant="default" className="font-display text-lg" onClick={() => { window.location.href = "/"; }}>Dig up a wallet 🪦</Button>
      </Card>
    </div>
  );
}
