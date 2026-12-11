// Local test harness: node test-autopsy.mjs <.dev.vars path> <token> [wallet]
import { readFileSync } from "node:fs";
import { runAutopsy } from "../functions/_lib/autopsy";
import { cg } from "../functions/_lib/cg";
const [varsPath, token, wallet] = process.argv.slice(2);
const key = (readFileSync(varsPath, "utf8").match(/COINGECKO_API_KEY=(.*)/) ?? [])[1]?.trim() ?? "";
const env = { COINGECKO_API_KEY: key };
if (token && token !== "-") {
  const a = await runAutopsy(env, token);
  console.log(JSON.stringify({ ...a, chart: `${a.chart.length} pts` }, null, 2));
}
if (wallet) {
  const r = await cg(env, `/onchain/wallets/${wallet}/balances`, { networks: "solana", token_type: "non_native", per_page: 100, sort: "value_usd_asc" });
  const b = r?.data?.attributes?.balances ?? [];
  console.log("holdings:", b.length);
  for (const x of b.slice(0, 15)) console.log(x.symbol, x.address, x.value_usd, x.total_reserve_in_usd);
}
