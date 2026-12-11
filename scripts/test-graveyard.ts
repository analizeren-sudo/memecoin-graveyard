import { readFileSync } from "node:fs";
import { onRequestGet } from "../functions/api/graveyard";
const [varsPath, wallet] = process.argv.slice(2);
const key = (readFileSync(varsPath, "utf8").match(/COINGECKO_API_KEY=(.*)/) ?? [])[1]?.trim() ?? "";
const res = await (onRequestGet as any)({ request: new Request(`https://x/api/graveyard?wallet=${wallet}`), env: { COINGECKO_API_KEY: key } });
const j: any = await res.json();
console.log(res.status, { total: j.total, alive: j.alive, held: j.held, traded: j.traded, graves: j.graves?.length, err: j.error });
for (const g of (j.graves ?? []).slice(0, 30)) console.log(g.status.padEnd(8), g.symbol.padEnd(10), "bal", g.balance, "in", g.boughtUsd, "out", g.soldUsd, "res", g.reserveUsd && Math.round(g.reserveUsd), "vol", g.volume24hUsd);
