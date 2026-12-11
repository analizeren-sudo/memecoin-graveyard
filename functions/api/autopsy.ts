import { Env, fail, isSolAddress, json } from "../_lib/cg";
import { runAutopsy } from "../_lib/autopsy";

// GET /api/autopsy?token=<solana token address>
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const token = new URL(request.url).searchParams.get("token");
  if (!isSolAddress(token)) return json({ error: "Invalid Solana token address" }, 400);
  try {
    return json(await runAutopsy(env, token), 200, { "cache-control": "public, max-age=600" });
  } catch (e) {
    return fail(e);
  }
};
