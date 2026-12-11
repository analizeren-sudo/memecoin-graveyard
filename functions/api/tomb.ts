import { cgSoft, type Env } from "../_lib/cg";
import { decodeCert, tombSvg } from "../_lib/tomb";

// GET /api/tomb?d=<cert> → tombstone SVG (NFT image).
// The token's logo (from CoinGecko Token Info) is embedded as a data URI in the
// photo medallion, because an SVG shown as an image can't load outside files.
async function logoDataUri(env: Env, address: string): Promise<string | null> {
  try {
    const info = await cgSoft(env, `/onchain/networks/solana/tokens/${address}/info`);
    const img = info?.data?.attributes?.image;
    const url: string | undefined = img?.small ?? img?.large ?? info?.data?.attributes?.image_url;
    if (!url || url.includes("missing")) return null;
    const r = await fetch(url, { cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.byteLength > 400_000) return null;
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return `data:${type.split(";")[0]};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const cert = decodeCert(new URL(request.url).searchParams.get("d") ?? "");
  if (!cert) return new Response("Bad certificate", { status: 400 });
  const logo = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cert.a) ? await logoDataUri(env, cert.a) : null;
  return new Response(tombSvg(cert, logo), {
    headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" },
  });
};
