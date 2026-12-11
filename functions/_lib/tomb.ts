// Tombstone certificate: compact data encoded in the URL, so the NFT's image and
// metadata are frozen at mint time (they don't change if the data changes later).
export interface Cert {
  a: string; // token address
  n: string; // name
  s: string; // symbol
  b: number | null; // born (unix s)
  d: number | null; // died (unix s)
  l: number | null; // lifespan days
  h?: number | null; // lifespan hours (for short lives)
  c: string; // primary cause title
  p: number | null; // drawdown from peak, %
}

export function encodeCert(c: Cert): string {
  const bytes = new TextEncoder().encode(JSON.stringify(c));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCert(d: string): Cert | null {
  try {
    const bin = atob(d.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const c = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof c?.a !== "string" || typeof c?.n !== "string") return null;
    return c as Cert;
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[ch]!));
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const date = (ts: number | null) => (ts ? new Date(ts * 1000).toISOString().slice(0, 10) : "unknown");

export function lifeText(c: Pick<Cert, "l" | "h">): string {
  if (c.h !== undefined && c.h !== null && c.h < 48) {
    const m = Math.round(c.h * 60);
    return m < 60 ? `${m} minutes` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }
  return c.l === null ? "unknown" : `${c.l} day${c.l === 1 ? "" : "s"}`;
}

/** Font size that keeps `text` inside `width` px (Arial Black ≈ 0.66em per char). */
function fit(text: string, width: number, max: number, em = 0.74): number {
  return Math.max(12, Math.min(max, Math.floor(width / Math.max(1, text.length * em))));
}

export function tombSvg(c: Cert, logo?: string | null): string {
  const F = "'Arial Black','Arial Bold',Arial,sans-serif";
  const S = "Georgia,'Times New Roman',serif";
  const sym = clip("$" + c.s.toUpperCase(), 14);
  const name = clip(c.n, 30);
  const cause = clip(c.c.toUpperCase(), 26);
  const life = `LIVED ${lifeText(c).toUpperCase()}`;
  const dd = c.p === null ? "" : `${c.p.toFixed(1)}% FROM PEAK`;
  const dates = `${date(c.b)}  —  ${date(c.d)}`;
  // Chiselled text: a light lip below, dark cut on top.
  const eng = (x: number, y: number, t: string, size: number, font = F, cut = "#2b2d33", extra = "") =>
    `<text x="${x}" y="${y + 1.6}" text-anchor="middle" font-family="${font}" font-size="${size}" fill="#e9ebef" opacity="0.55" ${font === F ? 'font-weight="900"' : ""} ${extra}>${esc(t)}</text>` +
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="${font}" font-size="${size}" fill="${cut}" ${font === F ? 'font-weight="900"' : ""} ${extra}>${esc(t)}</text>`;
  const W = 336; // usable text width on the stone face
  const medal = logo
    ? `<image href="${logo}" x="338" y="176" width="124" height="148" preserveAspectRatio="xMidYMid slice" clip-path="url(#oval)" filter="url(#sepia)"/>`
    : `<g clip-path="url(#oval)"><rect x="338" y="176" width="124" height="148" fill="#d8cfb8"/><circle cx="400" cy="240" r="34" fill="#3a3530"/><circle cx="387" cy="236" r="8" fill="#d8cfb8"/><circle cx="413" cy="236" r="8" fill="#d8cfb8"/><rect x="384" y="268" width="32" height="18" rx="4" fill="#3a3530"/></g>`;
  const candle = (x: number) =>
    `<g><ellipse cx="${x}" cy="${640}" rx="40" ry="30" fill="url(#flameGlow)"/><rect x="${x - 9}" y="648" width="18" height="46" rx="3" fill="#efe6cf" stroke="#9c8f72" stroke-width="2"/><path d="M${x} 628 q9 12 0 20 q-9 -8 0 -20z" fill="#ffcf5a"/><path d="M${x} 636 q4 6 0 10 q-4 -4 0 -10z" fill="#fff6d0"/></g>`;
  const flower = (x: number, y: number, col: string) =>
    `<g><path d="M${x} ${y} q-6 22 2 40" stroke="#2f5d2a" stroke-width="3" fill="none"/>${[0, 72, 144, 216, 288].map((a) => `<circle cx="${(x + 8 * Math.cos((a * Math.PI) / 180)).toFixed(1)}" cy="${(y + 8 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" r="6" fill="${col}"/>`).join("")}<circle cx="${x}" cy="${y}" r="4" fill="#ffe14d"/></g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 800 800" width="800" height="800">
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140c2b"/><stop offset="0.55" stop-color="#4a2668"/><stop offset="0.85" stop-color="#c2507a"/><stop offset="1" stop-color="#ff9a4d"/></linearGradient>
  <radialGradient id="moonGlow"><stop offset="0" stop-color="#fff6d8" stop-opacity="0.55"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
  <radialGradient id="flameGlow"><stop offset="0" stop-color="#ffcf5a" stop-opacity="0.6"/><stop offset="1" stop-color="#ffcf5a" stop-opacity="0"/></radialGradient>
  <linearGradient id="granite" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9bdc6"/><stop offset="0.5" stop-color="#9196a1"/><stop offset="1" stop-color="#6c707b"/></linearGradient>
  <linearGradient id="plinth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d929c"/><stop offset="1" stop-color="#5d616b"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7dc7a"/><stop offset="0.5" stop-color="#c79a2b"/><stop offset="1" stop-color="#8a6512"/></linearGradient>
  <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5d2a"/><stop offset="1" stop-color="#132a12"/></linearGradient>
  <filter id="speckle" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.15  0 0 0 0 0.15  0 0 0 0 0.17  0 0 0 -1.6 1.05" result="d"/><feComposite in="d" in2="SourceGraphic" operator="in"/></filter>
  <filter id="sepia"><feColorMatrix type="matrix" values="0.39 0.69 0.17 0 0  0.35 0.62 0.15 0 0  0.27 0.48 0.12 0 0  0 0 0 1 0"/></filter>
  <filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>
  <clipPath id="oval"><ellipse cx="400" cy="250" rx="58" ry="70"/></clipPath>
</defs>
<rect width="800" height="800" fill="url(#sky)"/>
<circle cx="640" cy="130" r="120" fill="url(#moonGlow)"/><circle cx="640" cy="130" r="46" fill="#fff3cf"/><circle cx="626" cy="118" r="8" fill="#e9dcae"/><circle cx="655" cy="146" r="6" fill="#e9dcae"/>
<g fill="#fff" opacity="0.8"><circle cx="80" cy="70" r="1.8"/><circle cx="170" cy="140" r="1.3"/><circle cx="300" cy="50" r="1.6"/><circle cx="470" cy="90" r="1.2"/><circle cx="760" cy="260" r="1.5"/><circle cx="40" cy="240" r="1.2"/><circle cx="520" cy="30" r="1.4"/></g>
<path d="M0 560 Q120 520 240 548 T480 540 T800 530 V800 H0Z" fill="#241433" opacity="0.9"/>
<g fill="#1a0f26"><path d="M60 556 v-34 a16 16 0 0 1 32 0 v34z"/><rect x="128" y="520" width="6" height="40"/><rect x="117" y="530" width="28" height="6"/><path d="M660 548 v-40 a18 18 0 0 1 36 0 v40z"/><rect x="733" y="512" width="6" height="40"/><rect x="722" y="522" width="28" height="6"/></g>
<ellipse cx="400" cy="700" rx="300" ry="26" fill="#000" opacity="0.35" filter="url(#soft)"/>
<path d="M196 662 V316 a204 204 0 0 1 408 0 V662Z" fill="#3e4049" transform="translate(10 8)"/>
<path d="M196 662 V316 a204 204 0 0 1 408 0 V662Z" fill="url(#granite)" stroke="#4a4d56" stroke-width="5"/>
<path d="M196 662 V316 a204 204 0 0 1 408 0 V662Z" fill="#000" filter="url(#speckle)" opacity="0.55"/>
<path d="M218 656 V318 a182 182 0 0 1 364 0 V656" fill="none" stroke="#d4d7dd" stroke-width="2.5" opacity="0.55"/>
<path d="M222 656 V318 a178 178 0 0 1 356 0 V656" fill="none" stroke="#4f525b" stroke-width="2" opacity="0.6"/>
<ellipse cx="400" cy="250" rx="66" ry="78" fill="url(#gold)" stroke="#6b4e0e" stroke-width="2"/>
<ellipse cx="400" cy="250" rx="58" ry="70" fill="#d8cfb8"/>
${medal}
<ellipse cx="400" cy="250" rx="58" ry="70" fill="none" stroke="#6b4e0e" stroke-width="2"/>
${eng(400, 362, "R . I . P .", 24, S, "#2b2d33", 'letter-spacing="4"')}
${eng(400, 418, sym, fit(sym, W, 56))}
${eng(400, 450, name, fit(name, W, 24, 0.6), S, "#33353b", 'font-style="italic"')}
${eng(400, 490, dates, fit(dates, W, 22, 0.62), S)}
${eng(400, 524, life, fit(life, W - 30, 22))}
<path d="M300 540 H500" stroke="#3a3c42" stroke-width="2"/><path d="M300 542 H500" stroke="#e9ebef" stroke-width="1" opacity="0.5"/>
${eng(400, 566, "CAUSE OF DEATH", 15, F, "#3a3c42", 'letter-spacing="3"')}
${eng(400, 600, cause, fit(cause, W, 28), F, "#6e1414")}
${dd ? eng(400, 634, dd, fit(dd, W, 17), F, "#3a3c42") : ""}
<rect x="150" y="660" width="500" height="54" rx="4" fill="url(#plinth)" stroke="#40434b" stroke-width="4"/>
<rect x="150" y="660" width="500" height="54" rx="4" fill="#000" filter="url(#speckle)" opacity="0.45"/>
${eng(400, 695, "MEMECOIN GRAVEYARD", 22, S, "#26282d", 'letter-spacing="5"')}
<path d="M0 712 Q200 696 400 710 T800 706 V800 H0Z" fill="url(#grass)"/>
<g stroke="#3f7a35" stroke-width="3" stroke-linecap="round">${Array.from({ length: 34 }, (_, i) => { const x = 10 + i * 23.5; const h = 10 + ((i * 37) % 14); return `<path d="M${x} 716 l${(i % 3) - 1} -${h}"/>`; }).join("")}</g>
${flower(110, 690, "#ff5ec4")}${flower(150, 700, "#ffffff")}${flower(660, 692, "#a66bff")}${flower(700, 702, "#ff5ec4")}
${candle(118)}${candle(682)}
<text x="400" y="768" text-anchor="middle" font-family="${F}" font-size="15" fill="#cfe9c8" opacity="0.85" letter-spacing="1">ONCHAIN DATA: COINGECKO API · BURIED ON SOLANA</text>
</svg>`;
}
