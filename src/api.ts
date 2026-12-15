import type { Autopsy } from "../functions/_lib/autopsy";
export type { Autopsy };

export interface Grave {
  address: string; name: string; symbol: string; balance: number; valueUsd: number | null;
  boughtUsd: number | null; soldUsd: number | null; realizedPnlUsd: number | null; traded: boolean;
  reserveUsd: number | null; volume24hUsd: number | null; status: "dead" | "critical";
}
export interface Graveyard { wallet: string; total: number; alive: number; held: number; traded: number; graves: Grave[] }

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path);
  const body: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error ?? `Request failed (${r.status})`);
  return body as T;
}

// Bump when the response shape changes, so no browser or edge cache serves an old shape.
const V = "4";
export const fetchGraveyard = (wallet: string) => get<Graveyard>(`/api/graveyard?wallet=${wallet}&v=${V}`).then((y) => ({
  ...y, held: y.held ?? 0, traded: y.traded ?? 0,
  graves: (y.graves ?? []).map((g) => ({ ...g, traded: !!g.traded, boughtUsd: g.boughtUsd ?? null, soldUsd: g.soldUsd ?? null, volume24hUsd: g.volume24hUsd ?? null })),
}));
export const fetchAutopsy = (token: string) => get<Autopsy>(`/api/autopsy?token=${token}&v=${V}`).then((a) => ({
  ...a,
  candles: Array.isArray(a.candles) ? a.candles : [],
  holdersSeries: a.holdersSeries ?? [],
  causes: a.causes?.length ? a.causes : [{ code: "unknown", title: "Undetermined", detail: "Not enough onchain history to determine a cause." }],
  sources: (a.sources ?? []).map((s: any) => (typeof s === "string" ? { endpoint: s, usedFor: "" } : s)),
}));

export const isSolAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
export const resolveAddress = (address: string) => get<{ kind: "token" | "wallet"; address: string }>(`/api/resolve?address=${address}`);
