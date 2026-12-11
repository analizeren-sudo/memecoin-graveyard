import { json } from "../_lib/cg";
import type { StatsEnv } from "../_lib/stats";

// GET /api/stats → aggregate usage numbers for the private /admin page.
// Needs the x-admin-key header to match the ADMIN_KEY secret; otherwise it looks like nothing is here.
export const onRequestGet: PagesFunction<StatsEnv & { ADMIN_KEY?: string }> = async ({ request, env }) => {
  const key = request.headers.get("x-admin-key") ?? "";
  if (!env.ADMIN_KEY || key.length !== env.ADMIN_KEY.length || key !== env.ADMIN_KEY) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const db = env.DB;
  if (!db) return json({ enabled: false }, 200, { "cache-control": "no-store" });
  const day = 86400, nowS = Math.floor(Date.now() / 1000), from = nowS - 14 * day;
  const [since, w, g, t, m, causes, top, recent, mints, act] = await db.batch([
    db.prepare("SELECT v FROM meta WHERE k = 'since'"),
    db.prepare("SELECT COUNT(*) wallets, COALESCE(SUM(scans),0) scans, COALESCE(SUM(tokens),0) tokens, COALESCE(SUM(dead),0) dead, COALESCE(SUM(icu),0) icu, COALESCE(SUM(spent_dead),0) spent FROM wallets"),
    db.prepare("SELECT COUNT(*) graves, COALESCE(SUM(status='dead'),0) dead FROM graves"),
    db.prepare(`SELECT COUNT(*) tokens, COALESCE(SUM(autopsies),0) autopsies, COALESCE(SUM(status='dead'),0) dead,
      COALESCE(SUM(CASE WHEN status='dead' AND peak_mcap > COALESCE(now_mcap,0) THEN peak_mcap - COALESCE(now_mcap,0) END),0) evaporated,
      AVG(CASE WHEN status='dead' THEN lived_h END) avg_lived_h FROM tokens`),
    db.prepare("SELECT COUNT(*) mints FROM mints"),
    db.prepare("SELECT cause, COUNT(*) n FROM tokens WHERE status='dead' GROUP BY cause ORDER BY n DESC"),
    db.prepare("SELECT token, symbol, name, image, status, cause, peak_mcap, lived_h, autopsies FROM tokens ORDER BY autopsies DESC, last_ts DESC LIMIT 8"),
    db.prepare("SELECT token, symbol, name, image, status, cause, peak_mcap, lived_h, last_ts FROM tokens WHERE status='dead' ORDER BY last_ts DESC LIMIT 8"),
    db.prepare("SELECT asset, token, symbol, ts FROM mints ORDER BY ts DESC LIMIT 8"),
    db.prepare("SELECT (ts / 86400) * 86400 d, kind, COUNT(*) n FROM events WHERE ts >= ? GROUP BY d, kind ORDER BY d").bind(from),
  ]);
  const first = (r: D1Result) => (r.results?.[0] ?? {}) as any;
  return json({
    enabled: true,
    since: Number(first(since).v ?? nowS),
    updatedAt: nowS,
    wallets: first(w), graves: first(g), tokens: first(t), mints: first(m).mints ?? 0,
    causes: causes.results, top: top.results, recent: recent.results, recentMints: mints.results, activity: act.results,
  }, 200, { "cache-control": "private, no-store" });
};
