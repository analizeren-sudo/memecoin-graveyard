import { isSolAddress, json } from "../_lib/cg";
import { decodeCert } from "../_lib/tomb";
import type { StatsEnv } from "../_lib/stats";

// POST /api/mintlog {asset} → counts a tombstone mint, but only after reading the asset
// from Solana: it must be a Metaplex Core asset whose metadata URI is one of ours.
const CORE = "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d";
const RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];

async function rpc(env: StatsEnv, method: string, params: unknown[]) {
  for (const url of [env.SOLANA_RPC_URL, ...RPCS].filter(Boolean) as string[]) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8000) });
      if (r.ok) { const j: any = await r.json(); if (!j.error) return j.result; }
    } catch { /* next */ }
  }
  return null;
}

function readString(b: Uint8Array, o: number): [string, number] {
  const n = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
  if (n < 0 || n > 400 || o + 4 + n > b.length) throw new Error("bad string");
  return [new TextDecoder().decode(b.subarray(o + 4, o + 4 + n)), o + 4 + n];
}

export const onRequestPost: PagesFunction<StatsEnv> = async ({ request, env }) => {
  if (!env.DB) return json({ ok: false, reason: "stats disabled" }, 200, { "cache-control": "no-store" });
  const body: any = await request.json().catch(() => ({}));
  const asset = String(body?.asset ?? "");
  if (!isSolAddress(asset)) return json({ ok: false, reason: "bad asset" }, 400);
  if (await env.DB.prepare("SELECT 1 FROM mints WHERE asset = ?").bind(asset).first()) return json({ ok: true, known: true }, 200, { "cache-control": "no-store" });

  // Give the RPC a moment to see a freshly confirmed asset.
  let info: any = null;
  for (let i = 0; i < 4 && !info?.value; i++) {
    if (i) await new Promise((r) => setTimeout(r, 2000));
    info = await rpc(env, "getAccountInfo", [asset, { encoding: "base64", commitment: "confirmed" }]);
  }
  if (!info?.value || info.value.owner !== CORE) return json({ ok: false, reason: "not a Core asset" }, 400);
  try {
    const b = Uint8Array.from(atob(info.value.data[0]), (c) => c.charCodeAt(0));
    let o = 1 + 32; // key + owner
    const ua = b[o]; o += 1 + (ua === 0 ? 0 : 32); // update authority enum
    const [, o2] = readString(b, o);
    const [uri] = readString(b, o2);
    const u = new URL(uri);
    if (u.pathname !== "/api/meta" || !/memecoin-graveyard/.test(u.hostname)) return json({ ok: false, reason: "not ours" }, 400);
    const cert = decodeCert(u.searchParams.get("d") ?? "");
    if (!cert) return json({ ok: false, reason: "bad cert" }, 400);
    const sigs = await rpc(env, "getSignaturesForAddress", [asset, { limit: 20 }]);
    const ts = (Array.isArray(sigs) && sigs.length ? sigs[sigs.length - 1].blockTime : null) ?? Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO mints (asset, token, symbol, ts) VALUES (?, ?, ?, ?)").bind(asset, cert.a, cert.s.slice(0, 24), ts),
      env.DB.prepare("INSERT INTO events (ts, kind) VALUES (?, 'mint')").bind(ts),
    ]);
    return json({ ok: true }, 200, { "cache-control": "no-store" });
  } catch {
    return json({ ok: false, reason: "unreadable asset" }, 400);
  }
};
