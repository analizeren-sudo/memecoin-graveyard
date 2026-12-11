// Admin login. Username and password live only in Cloudflare secrets ADMIN_USER / ADMIN_PASS.
// A successful login gets a signed, HttpOnly session cookie (7 days) scoped to /api/admin.
import type { StatsEnv } from "./stats";

export type AdminEnv = StatsEnv & { ADMIN_USER?: string; ADMIN_PASS?: string };
const COOKIE = "mg_admin";
const TTL = 7 * 86400;
const enc = new TextEncoder();

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

/** Constant-time comparison of two strings (compares their hashes). */
export async function same(a: string, b: string) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

async function hmac(env: AdminEnv, msg: string) {
  // Changing the password invalidates every existing session.
  const key = await crypto.subtle.importKey("raw", enc.encode(`${env.ADMIN_PASS}:${env.STATS_SALT ?? ""}:session`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

export async function sessionCookie(env: AdminEnv) {
  const exp = Math.floor(Date.now() / 1000) + TTL;
  const v = `${exp}.${await hmac(env, String(exp))}`;
  return `${COOKIE}=${v}; Path=/api/admin; Max-Age=${TTL}; HttpOnly; Secure; SameSite=Strict`;
}
export const clearCookie = () => `${COOKIE}=; Path=/api/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export async function isAdmin(request: Request, env: AdminEnv) {
  if (!env.ADMIN_USER || !env.ADMIN_PASS) return false;
  const c = (request.headers.get("cookie") ?? "").split(/;\s*/).find((p) => p.startsWith(`${COOKIE}=`));
  const [exp, sig] = (c?.slice(COOKIE.length + 1) ?? "").split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return same(sig, await hmac(env, exp));
}

export const noStore = { "cache-control": "no-store" };
