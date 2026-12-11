import type { Env } from "../_lib/cg";

// POST /api/rpc → forwards Solana JSON-RPC calls (public endpoints often block browsers).
const ALLOWED = new Set([
  "getLatestBlockhash", "sendTransaction", "getSignatureStatuses", "getAccountInfo",
  "getBalance", "getMinimumBalanceForRentExemption", "getMultipleAccounts",
  "getFeeForMessage", "getRecentPrioritizationFees", "simulateTransaction", "getBlockHeight", "getEpochInfo", "getSlot",
]);

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await request.text();
  let parsed: any;
  try { parsed = JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
  const calls = Array.isArray(parsed) ? parsed : [parsed];
  if (calls.length > 10 || calls.some((c) => !ALLOWED.has(c?.method))) return new Response("Method not allowed", { status: 403 });
  const upstream = env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const res = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body });
  return new Response(res.body, { status: res.status, headers: { "content-type": "application/json" } });
};
