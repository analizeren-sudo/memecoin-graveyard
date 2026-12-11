import { fail, isSolAddress, json } from "../_lib/cg";
import { runAutopsy } from "../_lib/autopsy";
import { recordAutopsy, StatsEnv, track } from "../_lib/stats";

// GET /api/autopsy?token=<solana token address>
export const onRequestGet: PagesFunction<StatsEnv> = async (ctx) => {
  const { request, env } = ctx;
  const token = new URL(request.url).searchParams.get("token");
  if (!isSolAddress(token)) return json({ error: "Invalid Solana token address" }, 400);
  try {
    const a = await runAutopsy(env, token);
    track(ctx, env, (db) => recordAutopsy(db, a));
    return json(a, 200, { "cache-control": "public, max-age=600" });
  } catch (e) {
    return fail(e);
  }
};
