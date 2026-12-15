import { cg, cgSoft, Env, num } from "./cg";

export type Cause = { code: string; title: string; detail: string };

export interface Autopsy {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  status: "dead" | "critical" | "alive";
  born: number | null; // unix seconds (first candle / pool creation)
  peakAt: number | null;
  peakPrice: number | null;
  diedAt: number | null; // first day closing >= 90% below the peak
  lastTradeAt: number | null; // "last heartbeat"
  lifespanDays: number | null;
  lifespanHours: number | null;
  timeframe: "minute" | "hour" | "day";
  priceNow: number | null;
  drawdownPct: number | null; // from peak to now
  worstDayPct: number | null;
  worstDayAt: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  holdersPeak: number | null;
  holdersNow: number | null;
  top10Pct: number | null;
  liquidityRemovedUsd: number | null;
  biggestRemoveUsd: number | null;
  biggestRemoveAt: number | null;
  topPool: { address: string; name: string; dex: string | null } | null;
  causes: Cause[];
  coingeckoId: string | null;
  gtScore: number | null;
  gtScoreDetails: Record<string, number> | null;
  gtVerified: boolean | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  devAddress: string | null;
  devHoldingPct: number | null;
  launchpad: string | null; // e.g. "pump.fun → PumpSwap"
  biggestRemoveTx: string | null;
  biggestRemoveFrom: string | null;
  removedByDev: boolean;
  poolDex: string | null;
  candles: number[][]; // [ts, open, high, low, close, volumeUsd], ascending
  supply: number | null; // total supply, for market cap (price × supply)
  mcapStart: number | null; // first real candle open × supply
  mcapPeak: number | null;
  mcapAtDeath: number | null; // last real close before death
  mcapNow: number | null;
  lifeVolumeUsd: number | null; // volume across the charted life
  biggestGreen: { pct: number; at: number } | null;
  biggestRed: { pct: number; at: number } | null;
  holdersSeries: [number, number][]; // [ts, holders]
  sources: { endpoint: string; usedFor: string }[];
}

const toTs = (iso: string | null | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : null);
const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const fmtDate = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);

export async function runAutopsy(env: Env, address: string): Promise<Autopsy> {
  const N = "solana";
  const sources: { endpoint: string; usedFor: string }[] = [];
  const src = (endpoint: string, usedFor: string) => sources.push({ endpoint, usedFor });

  // 1) Token data + its pools (Token Data by Token Address). Dead tokens only
  //    resolve with include_inactive_source=true.
  const tok = await cg(env, `/onchain/networks/${N}/tokens/${address}`, { include: "top_pools", include_inactive_source: true });
  src("/onchain/networks/{network}/tokens/{address}", "Identity, pools, liquidity left, 24h volume");
  const ta = tok?.data?.attributes ?? {};
  type P = { address: string; name: string; dex: string | null; createdAt: number | null };
  const pools: P[] = (tok?.included ?? []).filter((x: any) => x.type === "pool").map((p: any) => ({
    address: p.attributes.address as string,
    name: p.attributes.name as string,
    dex: (p.relationships?.dex?.data?.id ?? null) as string | null,
    createdAt: toTs(p.attributes.pool_created_at),
  }));
  // Prefer graduated DEX pools (where trading actually happened) over launchpad curves.
  const rank = (dex: string | null) => (dex === "pumpswap" ? 0 : dex === "meteora-damm-v2" ? 1 : dex?.startsWith("raydium") ? 2 : dex?.includes("dbc") || dex === "pump-fun" ? 9 : 5);
  const sorted = [...pools].sort((a, b) => rank(a.dex) - rank(b.dex));
  const main = sorted[0] ?? null;
  const topPool = main ? { address: main.address, name: main.name, dex: main.dex } : null;
  // Liquidity events are supported on PumpSwap and Meteora DAMM v2 pools.
  const liqPools = pools.filter((p) => p.dex === "pumpswap" || p.dex === "meteora-damm-v2");

  // 2) Independent calls in parallel. Hourly candles cover ~41 days; older
  //    tokens get daily candles so the whole life fits.
  const firstPool = pools.map((p) => p.createdAt).filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null;
  const longLife = firstPool !== null && Date.now() / 1000 - firstPool > 40 * 86_400;
  const tf0 = longLife ? "day" : "hour";
  const candidates = sorted.slice(0, 3);
  const [ohlcvs, info, holdersChart, topHolders, ...liqs] = await Promise.all([
    // Price history from the top pools and the token itself; keep the richest one.
    Promise.all([
      ...candidates.map((p) => cgSoft(env, `/onchain/networks/${N}/pools/${p.address}/ohlcv/${tf0}`, { limit: 1000 })),
      cgSoft(env, `/onchain/networks/${N}/tokens/${address}/ohlcv/${tf0}`, { limit: 1000, include_inactive_source: true }),
    ]),
    cgSoft(env, `/onchain/networks/${N}/tokens/${address}/info`),
    cgSoft(env, `/onchain/networks/${N}/tokens/${address}/holders_chart`, { days: "max" }),
    cgSoft(env, `/onchain/networks/${N}/tokens/${address}/top_holders`, { holders: 20 }),
    ...liqPools.map((p) => cgSoft(env, `/onchain/networks/${N}/pools/${p.address}/liquidity_events`, { kind: "remove", per_page: 50 })),
  ]);
  const lists: number[][][] = ohlcvs.map((o: any) => o?.data?.attributes?.ohlcv_list ?? []);
  let best = 0;
  lists.forEach((l, i) => { if (clean(l).length > clean(lists[best]).length) best = i; });
  let raw: number[][] = lists[best] ?? [];
  // The pool behind the chosen history (the token-level series has no pool).
  const chartPool = best < candidates.length ? candidates[best] : main;
  let tf: "minute" | "hour" | "day" = longLife ? "day" : "hour";
  let tfLabel = longLife ? "one day" : "one hour";
  if (!longLife && raw.length >= 1000 && chartPool) {
    // Long life: switch to daily candles for the full history.
    const daily = await cgSoft(env, `/onchain/networks/${N}/pools/${chartPool.address}/ohlcv/day`, { limit: 1000 });
    if (daily?.data?.attributes?.ohlcv_list?.length) { raw = daily.data.attributes.ohlcv_list; tf = "day"; tfLabel = "one day"; }
  }
  if (raw.length) src(best < candidates.length ? "/onchain/networks/{network}/pools/{pool_address}/ohlcv/{timeframe}" : "/onchain/networks/{network}/tokens/{token_address}/ohlcv/{timeframe}", "Price history: peak, crash, time of death");
  if (info) src("/onchain/networks/{network}/tokens/{address}/info", "GT Score, developer wallet, mint & freeze authority");
  if (holdersChart) src("/onchain/networks/{network}/tokens/{token_address}/holders_chart", "Holder count over time (exodus)");
  if (topHolders) src("/onchain/networks/{network}/tokens/{address}/top_holders", "Supply concentration (pools excluded)");
  if (liqs.some(Boolean)) src("/onchain/networks/{network}/pools/{pool_address}/liquidity_events", "Liquidity removals: who, when, how much");

  // Candles [ts, o, h, l, c, volumeUsd], ascending. Drop dust candles: a $5 trade
  // in an empty pool can print an absurd price and fake a "peak".
  let candles = clean(raw);
  let { peakAt, peakPrice, crashAt, worstDayPct, worstDayAt } = analyze(candles);
  const lastMeaningfulTrade = candles.length ? candles[candles.length - 1][0] : null;

  // Birth = first pool creation (exact), else the first candle.
  const poolBirth = pools.map((p) => p.createdAt).filter((x): x is number => x !== null).reduce<number | null>((m, x) => (m === null || x < m ? x : m), null);
  const born = poolBirth ?? candles[0]?.[0] ?? null;
  if (worstDayPct !== null && worstDayPct >= 0) { worstDayPct = null; worstDayAt = null; }
  const lastTradeAt = num(ta.last_trade_timestamp) ?? lastMeaningfulTrade;
  const priceNow = num(ta.price_usd) ?? (candles.length ? candles[candles.length - 1][4] : null);
  const reserveUsd = num(ta.total_reserve_in_usd);
  const volume24hUsd = num(ta.volume_usd?.h24);

  const hList: [string, number][] = holdersChart?.data?.attributes?.token_holders_list ?? [];
  const holdersPeak = hList.length ? Math.max(...hList.map((h) => h[1])) : null;
  const holdersNow = hList.length ? hList[hList.length - 1][1] : null;

  const holders: any[] = topHolders?.data?.attributes?.holders ?? [];
  // Leave out pool / program accounts (e.g. "Pool Authority"): that supply is liquidity, not a holder.
  const isPool = (h: any) => /pool|authority|vault|amm|raydium|pump|meteora|orca|bonding|lp\b/i.test(h.label ?? "");
  const people = holders.filter((h) => !isPool(h)).slice(0, 10);
  const top10Pct = people.length ? people.reduce((s, h) => s + (num(h.percentage) ?? 0), 0) : null;

  const removes: any[] = liqs.flatMap((l: any) => (l?.data ?? []).map((e: any) => e.attributes));
  let liquidityRemovedUsd: number | null = null, biggestRemoveUsd: number | null = null, biggestRemoveAt: number | null = null;
  let biggestRemoveTx: string | null = null, biggestRemoveFrom: string | null = null;
  if (liqs.some(Boolean)) {
    liquidityRemovedUsd = removes.reduce((s, e) => s + (num(e.volume_in_usd) ?? 0), 0);
    for (const e of removes) {
      const v = num(e.volume_in_usd) ?? 0;
      if (biggestRemoveUsd === null || v > biggestRemoveUsd) {
        biggestRemoveUsd = v; biggestRemoveAt = toTs(e.block_timestamp);
        biggestRemoveTx = e.tx_hash ?? null; biggestRemoveFrom = e.tx_from_address ?? null;
      }
    }
  }

  // Time of death = when the liquidity collapsed: a large one-shot removal if there
  // was one, else the first close 90% below the peak, else the last real trade.
  // Same rule as the graveyard: dead = under $1K liquidity, or under $10 traded in 24h.
  const reserveDead = reserveUsd === null || reserveUsd < 1_000 || (volume24hUsd !== null && volume24hUsd < 10);
  const diedAt = (biggestRemoveUsd ?? 0) >= 1_000 && biggestRemoveAt && reserveDead
    ? biggestRemoveAt
    : reserveDead ? crashAt ?? lastTradeAt : null; // no time of death while it still lives
  const end = diedAt ?? lastTradeAt;
  const lifespanHours = born && end ? Math.max(0, (end - born) / 3600) : null;
  const lifespanDays = lifespanHours === null ? null : Math.round(lifespanHours / 24);

  // Short life: zoom in with minute candles covering the whole life.
  if (chartPool && born && end && (end - born) < 3 * 86_400) {
    const spanMin = (end - born) / 60 + 180;
    const aggregate = spanMin <= 1000 ? 1 : spanMin <= 5000 ? 5 : 15;
    const m = await cgSoft(env, `/onchain/networks/${N}/pools/${chartPool.address}/ohlcv/minute`, { aggregate, limit: 1000, before_timestamp: end + 7200 });
    const mc = clean(m?.data?.attributes?.ohlcv_list ?? []);
    if (mc.length >= 3) {
      candles = mc; tf = "minute"; tfLabel = aggregate === 1 ? "one minute" : `${aggregate} minutes`;
      ({ peakAt, peakPrice, crashAt, worstDayPct, worstDayAt } = analyze(candles));
      if (worstDayPct !== null && worstDayPct >= 0) { worstDayPct = null; worstDayAt = null; }
    }
  }

  // Daily candles are stamped at midnight, so the launch-day candle can start before the
  // pool existed, and its open can sit above every close. Keep the story in order:
  // the peak never comes before birth, and never below the first recorded price.
  const firstC = candles[0];
  if (firstC && peakPrice !== null && firstC[1] > peakPrice) { peakPrice = firstC[1]; peakAt = firstC[0]; }
  if (born && peakAt !== null && peakAt < born) peakAt = born;

  const status: Autopsy["status"] = reserveDead ? "dead"
    : (reserveUsd ?? 0) < 10_000 || (volume24hUsd !== null && volume24hUsd < 500) ? "critical" : "alive";

  const ia = info?.data?.attributes ?? {};
  const devAddress: string | null = ia.developer_address ?? null;
  const removedByDev = !!(devAddress && biggestRemoveFrom && devAddress === biggestRemoveFrom && (biggestRemoveUsd ?? 0) >= 1_000);
  const lp = ta.launchpad_details ?? ia.launchpad_details;
  const launchpad = lp?.completed ? `launchpad → ${main?.dex ?? "DEX"}` : main?.dex ?? null;

  const supply = num(ta.normalized_total_supply) ?? num(ia.normalized_total_supply);
  const lastBeforeDeath = diedAt ? [...candles].reverse().find((c) => c[0] <= diedAt) ?? null : candles[candles.length - 1] ?? null;
  let biggestGreen: { pct: number; at: number } | null = null, biggestRed: { pct: number; at: number } | null = null;
  for (const c of candles) {
    if (c[1] <= 0) continue;
    const pct = (c[4] / c[1] - 1) * 100;
    if (pct > 0 && (!biggestGreen || pct > biggestGreen.pct)) biggestGreen = { pct, at: c[0] };
    if (pct < 0 && (!biggestRed || pct < biggestRed.pct)) biggestRed = { pct, at: c[0] };
  }

  const drawdownPct = peakPrice && priceNow !== null ? (priceNow / peakPrice - 1) * 100 : null;

  // Cause of death: plain readings of the data, never accusations.
  const causes: Cause[] = [];
  if (biggestRemoveUsd && biggestRemoveUsd >= 1_000 && biggestRemoveAt) {
    causes.push({ code: "liquidity", title: "Liquidity removed", detail: `${fmtUsd(biggestRemoveUsd)} removed from a pool in a single transaction on ${fmtDate(biggestRemoveAt)}${removedByDev ? ", signed by the wallet CoinGecko lists as the token's developer" : ""}.` });
  }
  if (worstDayPct !== null && worstDayPct <= -60 && worstDayAt) {
    causes.push({ code: "crash", title: "Sudden crash", detail: `Price fell ${Math.abs(worstDayPct).toFixed(0)}% within ${tfLabel} on ${fmtDate(worstDayAt)}.` });
  }
  if (holdersPeak && holdersNow !== null && holdersPeak > 0 && holdersNow / holdersPeak <= 0.6) {
    causes.push({ code: "exodus", title: "Holder exodus", detail: `Holders dropped from ${holdersPeak.toLocaleString("en-US")} at peak to ${holdersNow.toLocaleString("en-US")}.` });
  }
  if (top10Pct !== null && top10Pct >= 50) {
    causes.push({ code: "concentration", title: "Concentrated supply", detail: `Top 10 wallets hold ${top10Pct.toFixed(0)}% of the supply.` });
  }
  if (!causes.length && drawdownPct !== null && drawdownPct <= -80) {
    causes.push({ code: "bleed", title: "Slow bleed", detail: `No single shock: a steady ${Math.abs(drawdownPct).toFixed(0)}% decline from the peak.` });
  }
  if (volume24hUsd !== null && volume24hUsd < 100) {
    causes.push({ code: "silence", title: "No pulse", detail: `Only ${fmtUsd(volume24hUsd)} traded in the last 24h.` });
  }
  if (!causes.length) causes.push({ code: "unknown", title: "Undetermined", detail: "Not enough onchain history to determine a cause." });

  return {
    address,
    name: ta.name ?? "Unknown",
    symbol: ta.symbol ?? "???",
    imageUrl: [ta.image_url, ia.image_url].find((u) => u && !String(u).includes("missing")) ?? null,
    status,
    born, peakAt, peakPrice, diedAt, lastTradeAt, drawdownPct, lifespanDays, lifespanHours, timeframe: tf, priceNow,
    worstDayPct, worstDayAt, reserveUsd, volume24hUsd, holdersPeak, holdersNow, top10Pct,
    liquidityRemovedUsd, biggestRemoveUsd, biggestRemoveAt, topPool, causes,
    candles: candles.slice(-600),
    supply,
    mcapStart: supply && candles.length ? candles[0][1] * supply : null,
    mcapPeak: supply && peakPrice ? peakPrice * supply : null,
    mcapAtDeath: supply && lastBeforeDeath ? lastBeforeDeath[4] * supply : null,
    mcapNow: supply && priceNow !== null ? priceNow * supply : null,
    lifeVolumeUsd: candles.length ? candles.reduce((s2, c) => s2 + (c[5] ?? 0), 0) : null,
    biggestGreen, biggestRed,
    coingeckoId: ta.coingecko_coin_id ?? ia.coingecko_coin_id ?? null,
    gtScore: num(ia.gt_score),
    gtScoreDetails: ia.gt_score_details ?? null,
    gtVerified: typeof ia.gt_verified === "boolean" ? ia.gt_verified : null,
    mintAuthority: ia.mint_authority ?? null,
    freezeAuthority: ia.freeze_authority ?? null,
    devAddress,
    devHoldingPct: num(ia.developer_holding_percentage),
    launchpad,
    biggestRemoveTx, biggestRemoveFrom, removedByDev,
    poolDex: main?.dex ?? null,
    holdersSeries: hList.map((h) => [toTs(h[0]) ?? 0, h[1]] as [number, number]),
    sources,
  };
}

const DUST_USD = 25;
function clean(raw: number[][]): number[][] {
  return [...raw].sort((a, b) => a[0] - b[0]).filter((c) => c[5] >= DUST_USD);
}

function analyze(candles: number[][]) {
  let peakAt: number | null = null, peakPrice: number | null = null, crashAt: number | null = null;
  let worstDayPct: number | null = null, worstDayAt: number | null = null;
  // Peak = highest candle close: a single wick from one odd trade can't fake it.
  for (const c of candles) if (peakPrice === null || c[4] > peakPrice) { peakPrice = c[4]; peakAt = c[0]; }
  for (const c of candles) if (peakAt !== null && c[0] >= peakAt && peakPrice && c[4] <= peakPrice * 0.1) { crashAt = c[0]; break; }
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const base = i > 0 ? Math.max(candles[i - 1][4], c[1]) : c[1];
    if (base > 0) {
      const pct = (c[4] / base - 1) * 100;
      if (worstDayPct === null || pct < worstDayPct) { worstDayPct = pct; worstDayAt = c[0]; }
    }
  }
  return { peakAt, peakPrice, crashAt, worstDayPct, worstDayAt };
}
