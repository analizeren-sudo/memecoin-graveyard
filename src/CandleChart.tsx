import { useMemo, useRef, useState } from "react";

// Candlestick chart of a token's life. Y axis in market cap (price × supply) by
// default, because "$259K → $0" reads better than "$0.000259 → $0.0000000003".
// Colours are CoinGecko's own up/down green and red.
const UP = "#16c784", DOWN = "#ea3943";
type C = number[]; // [ts, o, h, l, c, v]

const fmtMoney = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (a >= 1) return `$${n.toFixed(2)}`;
  if (a === 0) return "$0";
  return `$${n.toPrecision(3)}`;
};

/** Merge candles so at most `max` are drawn (keeps O/H/L/C/V correct). */
function bucket(cs: C[], max: number): C[] {
  if (cs.length <= max) return cs;
  const k = Math.ceil(cs.length / max), out: C[] = [];
  for (let i = 0; i < cs.length; i += k) {
    const g = cs.slice(i, i + k);
    out.push([g[0][0], g[0][1], Math.max(...g.map((c) => c[2])), Math.min(...g.map((c) => c[3])), g[g.length - 1][4], g.reduce((s, c) => s + c[5], 0)]);
  }
  return out;
}

export function CandleChart({
  candles, supply, peakAt, diedAt, removeAt, dropPct, timeframe,
}: { candles: C[]; supply: number | null; peakAt: number | null; diedAt: number | null; removeAt: number | null; dropPct: number | null; timeframe: string }) {
  const [mode, setMode] = useState<"mcap" | "price">(supply ? "mcap" : "price");
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const mult = mode === "mcap" && supply ? supply : 1;
  const cs = useMemo(() => bucket(candles.filter((c) => c[2] > 0 && c[3] > 0), 160), [candles]);

  if (cs.length < 2) {
    return <div className="rounded-base border-2 border-dashed border-border p-8 text-center">Not enough onchain trading history to draw candles. 🤷</div>;
  }

  const W = 900, H = 380, P = { l: 8, r: 78, t: 70, b: 30 }, VOL_H = 64;
  const priceH = H - P.t - P.b - VOL_H - 10;
  const t0 = cs[0][0], t1 = Math.max(cs[cs.length - 1][0], diedAt ?? 0, removeAt ?? 0);
  const step = cs.length > 1 ? (cs[cs.length - 1][0] - cs[0][0]) / (cs.length - 1) : 60;
  const span = Math.max(1, t1 - t0 + step);
  const x = (t: number) => P.l + ((t - t0 + step / 2) / span) * (W - P.l - P.r);
  const cw = Math.max(1.5, Math.min(14, ((W - P.l - P.r) / (span / step)) * 0.7));

  const lo = Math.min(...cs.map((c) => c[3])) * mult, hi = Math.max(...cs.map((c) => c[2])) * mult;
  const L0 = Math.log10(lo), L1 = Math.log10(hi) + 0.02;
  const y = (v: number) => P.t + (1 - (Math.log10(Math.max(v, lo)) - L0) / Math.max(1e-9, L1 - L0)) * priceH;
  const vmax = Math.max(...cs.map((c) => c[5]), 1);
  const vy0 = P.t + priceH + 10 + VOL_H;
  const vh = (v: number) => (v / vmax) * VOL_H;

  // Log ticks: 1-2-5 per decade within range.
  const ticks: number[] = [];
  for (let d = Math.floor(L0); d <= Math.ceil(L1); d++) for (const m of [1, 2, 5]) { const v = m * 10 ** d; if (v >= lo && v <= hi * 1.05) ticks.push(v); }
  const shownTicks = ticks.length > 7 ? ticks.filter((_, i) => i % Math.ceil(ticks.length / 7) === 0) : ticks;

  const short = span < 3 * 86400;
  const tlabel = (t: number) => (short ? new Date(t * 1000).toISOString().slice(11, 16) : new Date(t * 1000).toISOString().slice(0, 10));
  const xticks = Array.from({ length: 5 }, (_, i) => t0 + (span * i) / 4);

  const flag = (t: number | null, label: string, bg: string, fg: string, row: number) => {
    if (!t) return null;
    const fx = Math.min(W - P.r - 120, Math.max(P.l, x(t) - 8));
    return (
      <g key={label}>
        <line x1={x(t)} x2={x(t)} y1={10 + row * 26 + 20} y2={vy0} stroke="#0b0b0b" strokeWidth={2} strokeDasharray={label.includes("death") ? "0" : "5 4"} />
        <rect x={fx} y={10 + row * 26} width={118} height={22} rx={5} fill={bg} stroke="#0b0b0b" strokeWidth={2} />
        <text x={fx + 59} y={25 + row * 26} textAnchor="middle" fontFamily="Space Mono, monospace" fontSize={12} fontWeight={700} fill={fg}>{label}</text>
      </g>
    );
  };

  const onMove = (e: React.PointerEvent) => {
    const svg = svgRef.current; if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0, bd = Infinity;
    cs.forEach((c, i) => { const d = Math.abs(x(c[0]) - px); if (d < bd) { bd = d; best = i; } });
    setHover(best);
  };

  const hc = hover !== null ? cs[hover] : null;
  const lastBefore = diedAt ? [...cs].reverse().find((c) => c[0] <= diedAt) : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex overflow-hidden rounded-base border-2 border-border text-xs font-bold shadow-shadow">
          {supply && <button className={`cursor-pointer px-3 py-1 ${mode === "mcap" ? "bg-foreground text-main" : "bg-white"}`} onClick={() => setMode("mcap")}>Market cap</button>}
          <button className={`cursor-pointer px-3 py-1 ${mode === "price" ? "bg-foreground text-main" : "bg-white"}`} onClick={() => setMode("price")}>Price</button>
        </div>
        <span className="font-mono text-xs">{cs.length} {timeframe} candles{cs.length < candles.length ? " (merged)" : ""} · hover for details</span>
      </div>

      <div className="relative">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none select-none rounded-base border-2 border-border bg-[#fffbea]"
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Candlestick chart of the token's life">
          {shownTicks.map((v) => (
            <g key={v}>
              <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#0b0b0b" strokeOpacity={0.08} />
              <text x={W - P.r + 6} y={y(v) + 4} fontFamily="Space Mono, monospace" fontSize={12} fill="#0b0b0b">{fmtMoney(v)}</text>
            </g>
          ))}
          <line x1={P.l} x2={W - P.r} y1={vy0} y2={vy0} stroke="#0b0b0b" strokeOpacity={0.3} />
          <text x={W - P.r + 6} y={vy0 - VOL_H + 10} fontFamily="Space Mono, monospace" fontSize={11} fill="#0b0b0b" opacity={0.7}>vol</text>

          {cs.map((c, i) => {
            const up = c[4] >= c[1], col = up ? UP : DOWN, cx = x(c[0]);
            const yo = y(c[1] * mult), yc = y(c[4] * mult);
            return (
              <g key={c[0]} opacity={hover === null || hover === i ? 1 : 0.55}>
                <rect x={cx - cw / 2} y={vy0 - vh(c[5])} width={cw} height={Math.max(1, vh(c[5]))} fill={col} opacity={0.45} />
                <line x1={cx} x2={cx} y1={y(c[2] * mult)} y2={y(c[3] * mult)} stroke={col} strokeWidth={Math.max(1, cw / 5)} />
                <rect x={cx - cw / 2} y={Math.min(yo, yc)} width={cw} height={Math.max(1.5, Math.abs(yc - yo))} fill={col} stroke="#0b0b0b" strokeWidth={cw > 5 ? 1 : 0} />
              </g>
            );
          })}

          {/* The fall after the last real candle: liquidity gone, price to ~0. */}
          {diedAt && lastBefore && dropPct !== null && dropPct <= -90 && (
            <g>
              <path d={`M${x(lastBefore[0])},${y(lastBefore[4] * mult)} L${x(diedAt)},${y(lastBefore[4] * mult)} L${x(diedAt)},${P.t + priceH}`} fill="none" stroke={DOWN} strokeWidth={4} strokeLinejoin="round" />
              <path d={`M${x(diedAt) - 9},${P.t + priceH - 14} L${x(diedAt)},${P.t + priceH} L${x(diedAt) + 9},${P.t + priceH - 14}`} fill="none" stroke={DOWN} strokeWidth={4} strokeLinecap="round" />
              <text x={x(diedAt) - 12} y={P.t + priceH - 20} textAnchor="end" fontFamily="Space Mono, monospace" fontSize={15} fontWeight={700} fill={DOWN}>{dropPct.toFixed(0)}% ↓ off the chart</text>
            </g>
          )}

          {flag(peakAt, "🚀 peak", "#9dff2f", "#0b0b0b", 0)}
          {removeAt && removeAt !== diedAt ? flag(removeAt, "💧 liq. pulled", "#4de8ff", "#0b0b0b", 1) : null}
          {flag(diedAt, "💀 death", "#ff4545", "#ffffff", 1)}

          {xticks.map((t, i) => (
            <text key={i} x={Math.min(W - P.r - 4, Math.max(P.l + 2, x(t)))} y={H - 9} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} fontFamily="Space Mono, monospace" fontSize={12}>
              {tlabel(t)}{i === 4 && short ? " UTC" : ""}
            </text>
          ))}

          {hc && <line x1={x(hc[0])} x2={x(hc[0])} y1={P.t - 4} y2={vy0} stroke="#0b0b0b" strokeWidth={1} strokeDasharray="3 3" />}
        </svg>

        {hc && (
          <div className="pointer-events-none absolute top-2 z-10 rounded-base border-2 border-border bg-white px-3 py-2 font-mono text-[11px] leading-snug shadow-shadow"
            style={{ left: `${Math.min(70, Math.max(1, (x(hc[0]) / W) * 100 - 12))}%` }}>
            <div className="font-bold">{new Date(hc[0] * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</div>
            <div>open {fmtMoney(hc[1] * mult)} · close <b style={{ color: hc[4] >= hc[1] ? UP : DOWN }}>{fmtMoney(hc[4] * mult)}</b></div>
            <div>high {fmtMoney(hc[2] * mult)} · low {fmtMoney(hc[3] * mult)}</div>
            <div>{hc[1] > 0 ? `${hc[4] >= hc[1] ? "+" : ""}${((hc[4] / hc[1] - 1) * 100).toFixed(1)}%` : ""} · volume {fmtMoney(hc[5])}</div>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs font-bold opacity-70">
        Source: CoinGecko onchain OHLCV{mode === "mcap" ? " · market cap = price × total supply" : ""}. Candles with under $25 volume are hidden so dust trades can't fake a peak.
      </p>
    </div>
  );
}

export { fmtMoney };
