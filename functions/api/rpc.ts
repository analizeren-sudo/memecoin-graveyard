import type { Env } from "../_lib/cg";

// POST /api/rpc → forwards Solana JSON-RPC calls. Public RPCs block many cloud IPs
// (api.mainnet-beta returns 403 to Cloudflare), so we try a list and fall through
// to the next one on 403/429/5xx.
const ALLOWED = new Set([
  "getLatestBlockhash", "sendTransaction", "getSignatureStatuses", "getAccountInfo",
  "getBalance", "getMinimumBalanceForRentExemption", "getMultipleAccounts",
  "getFeeForMessage", "getRecentPrioritizationFees", "simulateTransaction", "getBlockHeight", "getEpochInfo", "getSlot",
]);
const FALLBACKS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await request.text();
  let parsed: any;
  try { parsed = JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
  const calls = Array.isArray(parsed) ? parsed : [parsed];
  if (calls.length > 10 || calls.some((c) => !ALLOWED.has(c?.method))) return new Response("Method not allowed", { status: 403 });

  const upstreams = [env.SOLANA_RPC_URL, ...FALLBACKS].filter(Boolean) as string[];
  let last: Response | null = null;
  for (const url of upstreams) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(10_000) });
      if (res.ok) return new Response(res.body, { status: 200, headers: { "content-type": "application/json" } });
      last = res;
      if (![403, 408, 429].includes(res.status) && res.status < 500) break;
    } catch { /* try the next one */ }
  }
  return new Response(last ? await last.text() : JSON.stringify({ jsonrpc: "2.0", error: { code: 503, message: "No Solana RPC reachable" } }), {
    status: last?.status ?? 503, headers: { "content-type": "application/json" },
  });
};
