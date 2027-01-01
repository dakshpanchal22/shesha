-- Krypto Shesha: storage layer (Cloudflare D1)
CREATE TABLE IF NOT EXISTS quotes (
  venue TEXT NOT NULL, market TEXT NOT NULL, symbol TEXT NOT NULL,
  last REAL, bid REAL, ask REAL, mark REAL, vol_usd REAL,
  funding REAL, next_funding_ms INTEGER, oi_usd REAL,
  ts INTEGER NOT NULL, seen INTEGER NOT NULL,
  PRIMARY KEY (venue, market, symbol)
);
CREATE TABLE IF NOT EXISTS quote_hist (
  ts INTEGER NOT NULL, venue TEXT NOT NULL, market TEXT NOT NULL, symbol TEXT NOT NULL,
  last REAL, vol_usd REAL,
  PRIMARY KEY (ts, venue, market, symbol)
);
CREATE TABLE IF NOT EXISTS oi_hist (
  ts INTEGER NOT NULL, venue TEXT NOT NULL, symbol TEXT NOT NULL, oi_usd REAL,
  PRIMARY KEY (ts, venue, symbol)
);
CREATE TABLE IF NOT EXISTS funding_hist (
  ts INTEGER NOT NULL, venue TEXT NOT NULL, symbol TEXT NOT NULL, rate REAL, realized INTEGER,
  PRIMARY KEY (ts, venue, symbol)
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, venue TEXT, ok INTEGER, rows INTEGER, ms INTEGER, err TEXT
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, rule TEXT, symbol TEXT, severity TEXT,
  message TEXT, value REAL, threshold REAL, dedupe TEXT
);
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, symbol TEXT, op TEXT NOT NULL,
  threshold REAL NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_qh ON quote_hist(symbol, ts);
CREATE INDEX IF NOT EXISTS idx_oih ON oi_hist(symbol, ts);
CREATE INDEX IF NOT EXISTS idx_fh ON funding_hist(symbol, venue, ts);
CREATE INDEX IF NOT EXISTS idx_runs ON runs(ts);
CREATE INDEX IF NOT EXISTS idx_alerts ON alerts(ts);
INSERT OR IGNORE INTO rules (id, kind, symbol, op, threshold, enabled, created_at) VALUES
  (1,'basis_bps',NULL,'abs_gt',25,1,0),
  (2,'funding_z',NULL,'abs_gt',2.0,1,0),
  (3,'dispersion_bps',NULL,'gt',15,1,0),
  (4,'venue_dev_bps',NULL,'abs_gt',12,1,0),
  (5,'oi_chg_1h_pct',NULL,'abs_gt',3.0,1,0);
