// Usage stats in Cloudflare D1 (binding DB). Everything here is best-effort:
// if the database is missing or a write fails, the user-facing request is unaffected.
import type { Env } from "./cg";

export type StatsEnv = Env & { DB?: D1Database; STATS_SALT?: string };
const now = () => Math.floor(Date.now() / 1000);

async function hashWallet(env: StatsEnv, wallet: string) {
  const data = new TextEncoder().encode(`${env.STATS_SALT ?? "memecoin-graveyard"}:${wallet}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function track(ctx: { waitUntil(p: Promise<unknown>): void }, env: StatsEnv, job: (db: D1Database) => Promise<unknown>) {
  if (!env.DB) return;
  ctx.waitUntil(job(env.DB).catch(() => undefined));
}

type G = { address: string; symbol: string; status: string; boughtUsd: number | null };

export async function recordScan(env: StatsEnv, db: D1Database, wallet: string, total: number, graves: G[]) {
  const t = now(), h = await hashWallet(env, wallet);
  const dead = graves.filter((g) => g.status === "dead");
  const icu = graves.length - dead.length;
  const spent = dead.reduce((s, g) => s + (g.boughtUsd ?? 0), 0);
  const isNew = !(await db.prepare("SELECT 1 FROM wallets WHERE h = ?").bind(h).first());
  const stmts = [
    db.prepare("INSERT INTO events (ts, kind) VALUES (?, 'scan')").bind(t),
    db.prepare(`INSERT INTO wallets (h, first_ts, last_ts, scans, tokens, dead, icu, spent_dead) VALUES (?1, ?2, ?2, 1, ?3, ?4, ?5, ?6)
      ON CONFLICT(h) DO UPDATE SET last_ts = ?2, scans = scans + 1, tokens = ?3, dead = ?4, icu = ?5, spent_dead = ?6`)
      .bind(h, t, total, dead.length, icu, spent),
    ...graves.slice(0, 200).map((g) =>
      db.prepare(`INSERT INTO graves (token, symbol, status, first_ts, last_ts, wallets) VALUES (?1, ?2, ?3, ?4, ?4, 1)
        ON CONFLICT(token) DO UPDATE SET symbol = ?2, status = ?3, last_ts = ?4, wallets = wallets + ?5`)
        .bind(g.address, g.symbol.slice(0, 24), g.status, t, isNew ? 1 : 0)),
  ];
  await db.batch(stmts);
}

export async function recordAutopsy(db: D1Database, a: any) {
  const t = now();
  const lived = a.lifespanHours ?? (a.lifespanDays != null ? a.lifespanDays * 24 : null);
  await db.batch([
    db.prepare("INSERT INTO events (ts, kind) VALUES (?, 'autopsy')").bind(t),
    db.prepare(`INSERT INTO tokens (token, symbol, name, image, status, cause, peak_mcap, now_mcap, lived_h, autopsies, first_ts, last_ts)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10)
      ON CONFLICT(token) DO UPDATE SET symbol = ?2, name = ?3, image = ?4, status = ?5, cause = ?6, peak_mcap = ?7, now_mcap = ?8, lived_h = ?9,
        autopsies = autopsies + 1, last_ts = ?10`)
      .bind(a.address, String(a.symbol).slice(0, 24), String(a.name).slice(0, 64),
        typeof a.imageUrl === "string" && a.imageUrl.startsWith("https://") ? a.imageUrl.slice(0, 400) : null,
        a.status, a.causes?.[0]?.code ?? "unknown", a.mcapPeak ?? null, a.mcapNow ?? null, lived, t),
  ]);
}
