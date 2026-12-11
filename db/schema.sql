-- Memecoin Graveyard usage stats (Cloudflare D1). Aggregates only:
-- wallets are stored as salted SHA-256 hashes, never as addresses.
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
INSERT OR IGNORE INTO meta (k, v) VALUES ('since', CAST(strftime('%s','now') AS TEXT));

CREATE TABLE IF NOT EXISTS wallets (
  h TEXT PRIMARY KEY, first_ts INTEGER, last_ts INTEGER, scans INTEGER DEFAULT 0,
  tokens INTEGER, dead INTEGER, icu INTEGER, spent_dead REAL
);
CREATE TABLE IF NOT EXISTS graves (
  token TEXT PRIMARY KEY, symbol TEXT, status TEXT, first_ts INTEGER, last_ts INTEGER, wallets INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tokens (
  token TEXT PRIMARY KEY, symbol TEXT, name TEXT, image TEXT, status TEXT, cause TEXT,
  peak_mcap REAL, now_mcap REAL, lived_h REAL, autopsies INTEGER DEFAULT 0, first_ts INTEGER, last_ts INTEGER
);
CREATE TABLE IF NOT EXISTS mints (
  asset TEXT PRIMARY KEY, token TEXT, symbol TEXT, ts INTEGER
);
CREATE TABLE IF NOT EXISTS events (
  ts INTEGER, kind TEXT
);
CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
CREATE TABLE IF NOT EXISTS login_fail (ip TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS login_fail_ip ON login_fail (ip, ts);
