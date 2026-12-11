import { cg, cgSoft, fail, isSolAddress, json, num } from "../_lib/cg";
import { recordScan, StatsEnv, track } from "../_lib/stats";

// GET /api/graveyard?wallet=<solana address>
// A wallet's graveyard = tokens it still holds + tokens it has traded before
// (most traders sell out, so holdings alone miss most of the bodies).
//   1. Token Balances by Wallet  → what it holds now
//   2. Wallet PnL                → every token it ever traded, with money in / out
//   3. Tokens Data (multi)       → remaining liquidity + 24h volume per token
// Dead  = under $1K liquidity left, or under $10 traded in 24h (flatlined).
// ICU   = under $10K liquidity, or under $500 traded in 24h.
const DEAD_RESERVE = 1_000, DEAD_VOLUME = 10;
const ICU_RESERVE = 10_000, ICU_VOLUME = 500;
const SKIP = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

type Row = {
  address: string; name: string; symbol: string;
  balance: number; valueUsd: number | null;
  boughtUsd: number | null; soldUsd: number | null; realizedPnlUsd: number | null; traded: boolean;
  reserveUsd: number | null; volume24hUsd: number | null; status: "dead" | "critical" | "alive";
};

export const onRequestGet: PagesFunction<StatsEnv> = async (ctx) => {
  const { request, env } = ctx;
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!isSolAddress(wallet)) return json({ error: "Invalid Solana wallet address" }, 400);

  try {
    const rows = new Map<string, Row>();
    const base = (address: string, name: string, symbol: string): Row => ({
      address, name: name ?? "Unknown", symbol: symbol ?? "???", balance: 0, valueUsd: null,
      boughtUsd: null, soldUsd: null, realizedPnlUsd: null, traded: false, reserveUsd: null, volume24hUsd: null, status: "dead",
    });

    // 1) Holdings and 2) trading history, in parallel.
    const [pnl, ...pages] = await Promise.all([
      cgSoft(env, `/onchain/wallets/${wallet}/pnl`, { networks: "solana" }),
      cg(env, `/onchain/wallets/${wallet}/balances`, { networks: "solana", token_type: "non_native", per_page: 100, page: 1 }),
    ]);
    const balances: any[] = [...(pages[0]?.data?.attributes?.balances ?? [])];
    for (let page = 2; page <= 3 && balances.length === (page - 1) * 100; page++) {
      const r = await cg(env, `/onchain/wallets/${wallet}/balances`, { networks: "solana", token_type: "non_native", per_page: 100, page });
      balances.push(...(r?.data?.attributes?.balances ?? []));
    }
    for (const b of balances) {
      if (b.network !== "solana" || SKIP.has(b.address)) continue;
      const r = rows.get(b.address) ?? base(b.address, b.name, b.symbol);
      r.balance = num(b.balance) ?? (num(b.balance_raw) ?? 0) / 10 ** (b.decimals ?? 0);
      r.valueUsd = num(b.value_usd);
      r.reserveUsd = num(b.total_reserve_in_usd);
      rows.set(b.address, r);
    }
    const stats: any[] = pnl?.data?.attributes?.token_stats ?? [];
    for (const t of stats) {
      if (t.network !== "solana" || SKIP.has(t.address)) continue;
      const r = rows.get(t.address) ?? base(t.address, t.name, t.symbol);
      r.boughtUsd = num(t.total_buy_usd);
      r.soldUsd = num(t.total_sell_usd);
      r.realizedPnlUsd = num(t.realized_pnl_usd);
      r.traded = (num(t.total_buy_count) ?? 0) + (num(t.total_sell_count) ?? 0) > 0;
      rows.set(t.address, r);
    }

    // 3) Liquidity + 24h volume for every token, 30 addresses per call.
    const addrs = [...rows.keys()];
    const chunks: string[][] = [];
    for (let i = 0; i < addrs.length; i += 30) chunks.push(addrs.slice(i, i + 30));
    const multi = await Promise.all(chunks.map((c) => cgSoft(env, `/onchain/networks/solana/tokens/multi/${c.join(",")}`, { include_inactive_source: true })));
    for (const m of multi) for (const t of m?.data ?? []) {
      const a = t.attributes ?? {};
      const r = rows.get(a.address);
      if (!r) continue;
      r.reserveUsd = num(a.total_reserve_in_usd) ?? r.reserveUsd;
      r.volume24hUsd = num(a.volume_usd?.h24);
      if (r.name === "Unknown" && a.name) r.name = a.name;
      if (r.symbol === "???" && a.symbol) r.symbol = a.symbol;
    }

    let alive = 0;
    const graves: Row[] = [];
    for (const r of rows.values()) {
      const res = r.reserveUsd ?? 0, vol = r.volume24hUsd;
      r.status = res < DEAD_RESERVE || (vol !== null && vol < DEAD_VOLUME) ? "dead"
        : res < ICU_RESERVE || (vol !== null && vol < ICU_VOLUME) ? "critical" : "alive";
      if (r.status === "alive") alive++;
      else graves.push(r);
    }
    // Biggest money first (what hurts most), then by remaining liquidity.
    graves.sort((a, b) => (b.boughtUsd ?? 0) - (a.boughtUsd ?? 0) || (a.reserveUsd ?? 0) - (b.reserveUsd ?? 0));

    track(ctx, env, (db) => recordScan(env, db, wallet, rows.size, graves));
    return json({
      wallet, total: rows.size, alive, held: balances.length, traded: stats.filter((t) => !SKIP.has(t.address)).length,
      graves, source: "CoinGecko API",
    });
  } catch (e) {
    return fail(e);
  }
};
