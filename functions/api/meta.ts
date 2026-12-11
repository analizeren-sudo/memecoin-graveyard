import { decodeCert, lifeText } from "../_lib/tomb";

// GET /api/meta?d=<cert> → Metaplex NFT metadata JSON
export const onRequestGet: PagesFunction = async ({ request }) => {
  const url = new URL(request.url);
  const d = url.searchParams.get("d") ?? "";
  const c = decodeCert(d);
  if (!c) return new Response("Bad certificate", { status: 400 });
  const image = `${url.origin}/api/tombpng?d=${d}`; // PNG: wallets/explorers skip SVG
  const date = (ts: number | null) => (ts ? new Date(ts * 1000).toISOString().slice(0, 10) : "unknown");
  const meta = {
    name: `RIP $${c.s}`.slice(0, 32),
    symbol: "RIP",
    description: `Death certificate for ${c.n} ($${c.s}), token ${c.a} on Solana. Cause of death: ${c.c}. Data: CoinGecko API. Memecoin Graveyard looks back at onchain history; it is not financial advice.`,
    image,
    external_url: `${url.origin}/?token=${c.a}`,
    attributes: [
      { trait_type: "Token", value: c.a },
      { trait_type: "Born", value: date(c.b) },
      { trait_type: "Died", value: date(c.d) },
      { trait_type: "Lifespan", value: lifeText(c) },
      { trait_type: "Cause of death", value: c.c },
      { trait_type: "From peak (%)", value: c.p === null ? "unknown" : Number(c.p.toFixed(1)) },
    ],
    properties: { files: [{ uri: image, type: "image/png" }], category: "image" },
  };
  return new Response(JSON.stringify(meta), {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" },
  });
};
