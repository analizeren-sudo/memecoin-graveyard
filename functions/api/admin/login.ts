import { json } from "../../_lib/cg";
import { AdminEnv, noStore, same, sessionCookie, sha } from "../../_lib/admin";

// POST /api/admin/login {user, pass}. Max 5 failed attempts per IP per 15 minutes.
const WINDOW = 15 * 60, MAX_FAILS = 5;

export const onRequestPost: PagesFunction<AdminEnv> = async ({ request, env }) => {
  if (!env.ADMIN_USER || !env.ADMIN_PASS) return json({ error: "Admin login is not set up yet." }, 503, noStore);
  const ip = await sha(`${env.STATS_SALT ?? ""}:${request.headers.get("cf-connecting-ip") ?? "?"}`);
  const now = Math.floor(Date.now() / 1000);
  const db = env.DB;
  if (db) {
    const r = await db.prepare("SELECT COUNT(*) n FROM login_fail WHERE ip = ? AND ts > ?").bind(ip, now - WINDOW).first<{ n: number }>();
    if ((r?.n ?? 0) >= MAX_FAILS) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429, noStore);
  }
  const body: any = await request.json().catch(() => ({}));
  const okUser = await same(String(body?.user ?? ""), env.ADMIN_USER);
  const okPass = await same(String(body?.pass ?? ""), env.ADMIN_PASS);
  if (!(okUser && okPass)) {
    if (db) await db.batch([
      db.prepare("INSERT INTO login_fail (ip, ts) VALUES (?, ?)").bind(ip, now),
      db.prepare("DELETE FROM login_fail WHERE ts < ?").bind(now - 86400),
    ]);
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: "Wrong username or password." }, 401, noStore);
  }
  if (db) await db.prepare("DELETE FROM login_fail WHERE ip = ?").bind(ip).run();
  return json({ ok: true }, 200, { ...noStore, "set-cookie": await sessionCookie(env) });
};
