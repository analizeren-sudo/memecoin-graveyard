import { readFileSync, writeFileSync } from "node:fs";
import { runAutopsy } from "../functions/_lib/autopsy";
const [varsPath, out, ...tokens] = process.argv.slice(2);
const key = (readFileSync(varsPath, "utf8").match(/COINGECKO_API_KEY=(.*)/) ?? [])[1]?.trim() ?? "";
const res: Record<string, unknown> = {};
for (const t of tokens) { const t0 = Date.now(); try { res[t] = await runAutopsy({ COINGECKO_API_KEY: key }, t); } catch (e) { res[t] = { error: String(e) }; } console.log(t.slice(0, 6), Date.now() - t0, "ms"); }
writeFileSync(out, JSON.stringify(res));
