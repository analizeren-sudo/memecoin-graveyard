// CoinGecko Pro API helper. The key lives only in the server environment
// (Cloudflare secret COINGECKO_API_KEY) and is never sent to the browser.
export interface Env {
  COINGECKO_API_KEY: string;
  SOLANA_RPC_URL?: string;
}

const BASE = "https://pro-api.coingecko.com/api/v3";

export class CgError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function cg<T = any>(env: Env, path: string, params: Record<string, string | number | boolean | undefined> = {}, timeoutMs = 15_000): Promise<T> {
  if (!env.COINGECKO_API_KEY) throw new CgError(500, "COINGECKO_API_KEY is not set");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  const res = await fetch(url.toString(), {
    headers: { accept: "application/json", "x-cg-pro-api-key": env.COINGECKO_API_KEY },
    // Cache identical upstream calls at the edge for a few minutes.
    cf: { cacheTtl: 300, cacheEverything: true },
    signal: AbortSignal.timeout(timeoutMs),
  } as RequestInit);
  if (!res.ok) throw new CgError(res.status, `CoinGecko ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

/** Same as cg() but returns null instead of throwing (for optional data). */
export async function cgSoft<T = any>(env: Env, path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T | null> {
  try {
    // Optional data: never let one slow call hold up the whole report.
    return await cg<T>(env, path, params, 8_000);
  } catch {
    return null;
  }
}

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", ...extra },
  });
}

export function fail(e: unknown) {
  const status = e instanceof CgError ? (e.status === 429 ? 429 : e.status >= 500 ? 502 : e.status) : 500;
  const msg = e instanceof Error ? e.message : "Unknown error";
  return json({ error: msg }, status, { "cache-control": "no-store" });
}

export const isSolAddress = (s: string | null): s is string => !!s && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
