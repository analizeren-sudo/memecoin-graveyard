// GET /api/tombpng?d=<cert> → the tombstone as PNG.
// Wallets and explorers (Solscan, Phantom…) don't display SVG NFT images, so we
// rasterise our SVG through wsrv.nl (open-source image proxy) and cache the PNG
// at the edge for a year: the certificate in the URL never changes.
export const onRequestGet: PagesFunction = async ({ request }) => {
  const url = new URL(request.url);
  const d = url.searchParams.get("d");
  if (!d) return new Response("Missing certificate", { status: 400 });
  const svg = `${url.host}/api/tomb?v=5&d=${d}`;
  const src = `https://wsrv.nl/?url=${encodeURIComponent(svg)}&output=png&w=800&h=800`;
  const res = await fetch(src, { cf: { cacheTtl: 31536000, cacheEverything: true } } as RequestInit);
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
    // Fall back to the SVG rather than a broken image.
    return Response.redirect(`${url.origin}/api/tomb?v=5&d=${d}`, 302);
  }
  return new Response(res.body, {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" },
  });
};
