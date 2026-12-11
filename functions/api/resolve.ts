import { cgSoft, Env, isSolAddress, json } from "../_lib/cg";

// GET /api/resolve?address=… → { kind: "token" | "wallet" }
// One input box takes either: if CoinGecko knows it as a token, it's a token.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const address = new URL(request.url).searchParams.get("address");
  if (!isSolAddress(address)) return json({ error: "That doesn't look like a Solana address." }, 400);
  const t = await cgSoft(env, `/onchain/networks/solana/tokens/${address}`, { include_inactive_source: true });
  return json({ kind: t?.data?.attributes?.address ? "token" : "wallet", address });
};
