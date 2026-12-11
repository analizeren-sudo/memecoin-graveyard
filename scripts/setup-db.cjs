// Creates (once) the D1 database for /stats, wires it into wrangler.toml,
// applies db/schema.sql, and adds a random STATS_SALT to .dev.vars if missing.
// Run from deploy.bat. Safe to run on every deploy.
const { execSync } = require("child_process");
const fs = require("fs");
const crypto = require("crypto");
const NAME = "memecoin-graveyard-stats";
const W = "npx -y wrangler@4";
const run = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

function findDb() {
  try {
    const out = run(`${W} d1 list --json`);
    const at = out.search(/^\s*\[\s*$|^\s*\[\s*\{|^\s*\[\]/m);
    const list = JSON.parse(out.slice(at));
    return list.find((d) => d.name === NAME);
  } catch { return null; }
}

let db = findDb();
if (!db) {
  console.log(`Creating D1 database ${NAME}...`);
  run(`${W} d1 create ${NAME}`);
  db = findDb();
}
if (!db) { console.error("Could not create or find the D1 database. Stats will stay off; the site still works."); process.exit(0); }
const id = db.uuid || db.database_id || db.id;

let toml = fs.readFileSync("wrangler.toml", "utf8");
// Always (re)write our block, replacing any D1 block wrangler may have added on its own.
const block = `[[d1_databases]]\nbinding = "DB"\ndatabase_name = "${NAME}"\ndatabase_id = "${id}"\n`;
const clean = toml.replace(/\[\[d1_databases\]\][^\[]*/g, "").trimEnd();
if (!toml.includes(`database_id = "${id}"`) || !toml.includes('binding = "DB"') || clean + "\n\n" + block !== toml) {
  fs.writeFileSync("wrangler.toml", clean + "\n\n" + block);
  console.log("wrangler.toml: DB binding set");
}

console.log("Applying db/schema.sql ...");
run(`${W} d1 execute ${NAME} --remote --file db/schema.sql -y`);

let vars = fs.existsSync(".dev.vars") ? fs.readFileSync(".dev.vars", "utf8") : "";
if (!/^STATS_SALT=/m.test(vars)) {
  fs.writeFileSync(".dev.vars", vars.trimEnd() + `\nSTATS_SALT=${crypto.randomBytes(24).toString("hex")}\n`);
  console.log(".dev.vars: STATS_SALT added");
}
vars = fs.readFileSync(".dev.vars", "utf8");
let m = vars.match(/^ADMIN_KEY=(.+)$/m);
if (!m) {
  const k = crypto.randomBytes(18).toString("base64url");
  fs.writeFileSync(".dev.vars", vars.trimEnd() + `\nADMIN_KEY=${k}\n`);
  m = [null, k];
  console.log(".dev.vars: ADMIN_KEY added");
}
// Private link to the admin panel, kept next to the project (never committed).
fs.writeFileSync("admin-link.txt", `Your private stats panel (do not share this link):\nhttps://memecoin-graveyard.pages.dev/admin#key=${m[1].trim()}\n`);
console.log("Stats database ready. Your private panel link is in admin-link.txt");
