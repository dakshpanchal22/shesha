// Layer 4: the API. Everything it returns is either a stored fact or computed by the engine.
import { ingestAll, candles as venueCandles } from './venues.js';
import { computeBoard, evaluateRules, venueDeviations } from './engine.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'cache-control': 'no-store'
};
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS }
});

const COVERAGE = {
  note: 'Every number on the terminal comes from one of these sources. Each entry states what it is and what it cannot do.',
  sources: [
    { id: 'okx', kind: 'venue', markets: ['perp', 'spot'], ccy: 'USDT',
      endpoint: 'https://www.okx.com/api/v5/market/tickers',
      gives: ['last', 'bid', 'ask', '24h volume', 'open interest', 'funding rate'],
      limits: ['funding is per instrument and rate limited, so only the top names are polled each tick',
               'volume is converted from base volume at last price, an approximation, not venue turnover'] },
    { id: 'bitget', kind: 'venue', markets: ['perp'], ccy: 'USDT',
      endpoint: 'https://api.bitget.com/api/v2/mix/market/tickers',
      gives: ['last', 'bid', 'ask', 'mark', 'usdt volume', 'open interest', 'funding rate'],
      limits: ['funding and open interest are whatever the ticker carries; not re-polled per instrument'] },
    { id: 'gate', kind: 'venue', markets: ['perp'], ccy: 'USDT',
      endpoint: 'https://api.gateio.ws/api/v4/futures/usdt/tickers',
      gives: ['last', 'bid', 'ask', 'mark', 'settle volume', 'open interest', 'funding rate'],
      limits: ['open interest is contract count times last price, an approximation'] },
    { id: 'kraken', kind: 'venue', markets: ['spot'], ccy: 'USD',
      endpoint: 'https://api.kraken.com/0/public/Ticker',
      gives: ['last', 'bid', 'ask', '24h volume'],
      limits: ['USD quoted, never mixed into a USDT basis', 'ten majors only'] }
  ],
  rules: [
    'A composite needs at least two fresh legs in the same quote currency.',
    'Every leg carries its own age; staleness is never averaged into one word.',
    'Basis is perp USDT against spot USDT. USD spot is shown separately and labelled.',
    'A row with no fresh second leg says single-leg, and the screen says so.'
  ]
};

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(runIngest(env)); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      switch (url.pathname) {
        case '/': return json({ name: 'krypto-shesha api', version: '0.1.0', endpoints: ['/v1/health', '/v1/board', '/v1/sym?symbol=BTC', '/v1/hist', '/v1/candles', '/v1/alerts', '/v1/coverage', '/collect'] });
        case '/v1/coverage': return json(COVERAGE);
        case '/v1/health': return json(await health(env));
        case '/v1/board': return json(await board(env, url));
        case '/v1/sym': return json(await sym(env, url));
        case '/v1/hist': return json(await hist(env, url));
        case '/v1/alerts': return json(await alerts(env, url));
        case '/v1/candles': return json({ venue: url.searchParams.get('venue') || 'okx', symbol: url.searchParams.get('symbol') || 'BTC', tf: url.searchParams.get('tf') || '1m', candles: await venueCandles(url.searchParams.get('venue') || 'okx', url.searchParams.get('symbol') || 'BTC', url.searchParams.get('tf') || '1m', Number(url.searchParams.get('limit') || 240)) });
        case '/collect': return json(await runIngest(env));
        case '/v1/diag': return json(await diag());
        default: return json({ error: 'not_found', path: url.pathname }, 404);
      }
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500);
    }
  }
};

// Reachability probe: which public feeds can this Worker actually reach, and how fast.
// Kept because the answer differs by venue and by network, and guessing it costs a day.
async function diag() {
  const targets = [
    ['okx.tickers', 'https://www.okx.com/api/v5/market/tickers?instType=SWAP'],
    ['okx.candles', 'https://www.okx.com/api/v5/market/candles?instId=BTC-USDT-SWAP&bar=1m&limit=3'],
    ['bitget.tickers', 'https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES'],
    ['gate.tickers', 'https://api.gateio.ws/api/v4/futures/usdt/tickers'],
    ['kraken.ticker', 'https://api.kraken.com/0/public/Ticker?pair=XBTUSD'],
    ['coinbase.ticker', 'https://api.exchange.coinbase.com/products/BTC-USD/ticker'],
    ['binance.ticker', 'https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=BTCUSDT'],
    ['bybit.ticker', 'https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT'],
    ['mexc.tickers', 'https://contract.mexc.com/api/v1/contract/ticker'],
    ['kucoin.futures', 'https://api-futures.kucoin.com/api/v1/contracts/active'],
    ['htx.swap', 'https://api.hbdm.com/linear-swap-ex/market/detail/batch_merged'],
    ['deribit', 'https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future'],
    ['phemex', 'https://api.phemex.com/orders/activeList?symbol=BTCUSD'],
    ['coinex', 'https://api.coinex.com/v2/futures/ticker'],
    ['cryptocom', 'https://api.crypto.com/exchange/v1/public/get-tickers?instrument_name=BTCUSD-PERP'],
    ['okx.tickers2', 'https://www.okx.com/api/v5/market/tickers?instType=SWAP'],
    ['coingecko.global', 'https://api.coingecko.com/api/v3/global'],
    ['defillama.chains', 'https://api.llama.fi/v2/chains']
  ];
  const out = [];
  for (const [name, url] of targets) {
    const t0 = Date.now();
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', accept: 'application/json' } });
      const txt = await r.text();
      out.push({ name, status: r.status, ms: Date.now() - t0, bytes: txt.length, ok: r.ok });
    } catch (e) {
      out.push({ name, status: 0, ms: Date.now() - t0, error: String((e && e.message) || e).slice(0, 120), ok: false });
    }
  }
  return { checked_at: new Date().toISOString(), targets: out };
}

async function health(env) {
  const now = Date.now();
  const { results: runs } = await env.DB.prepare(
    'SELECT venue, ok, rows, ms, err, ts FROM runs ORDER BY ts DESC LIMIT 30').all();
  const counts = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM quotes) AS quotes, (SELECT COUNT(*) FROM quote_hist) AS quote_hist, (SELECT COUNT(*) FROM oi_hist) AS oi_hist, (SELECT COUNT(*) FROM funding_hist) AS funding_hist, (SELECT COUNT(*) FROM alerts) AS alerts').first();
  const last = {};
  for (const r of runs) if (!(r.venue in last)) last[r.venue] = r;
  return {
    now,
    layers: {
      ingestion: Object.entries(last).map(([venue, r]) => ({ venue, ok: !!r.ok, rows: r.rows, ms: r.ms, err: r.err, age_ms: now - r.ts })),
      storage: counts,
      engine: { status: 'live', rules: 'stored in rules table, evaluated on every tick' }
    },
    runs
  };
}

async function board(env, url) {
  const now = Date.now();
  const minVol = Number(url.searchParams.get('min_vol') || 300000);
  const limit = Math.min(Number(url.searchParams.get('limit') || 60), 300);
  const { results } = await env.DB.prepare('SELECT * FROM quotes').all();
  let rows = computeBoard(results || [], now).filter((r) => (r.vol_usd || 0) >= minVol);
  rows = rows.slice(0, limit);
  return { as_of: now, count: rows.length, rows };
}

async function sym(env, url) {
  const symbol = (url.searchParams.get('symbol') || 'BTC').toUpperCase();
  const now = Date.now();
  const { results } = await env.DB.prepare('SELECT * FROM quotes WHERE symbol = ?').bind(symbol).all();
  const row = computeBoard(results || [], now).find((r) => r.symbol === symbol) || null;
  const fund = await env.DB.prepare(
    'SELECT venue, ts, rate FROM funding_hist WHERE symbol = ? ORDER BY ts DESC LIMIT 200').bind(symbol).all();
  const oi = await env.DB.prepare(
    'SELECT ts, SUM(oi_usd) AS oi_usd FROM oi_hist WHERE symbol = ? GROUP BY ts ORDER BY ts DESC LIMIT 200').bind(symbol).all();
  return {
    as_of: now, symbol, row,
    deviations: row ? venueDeviations(row) : [],
    funding_history: fund.results || [],
    oi_history: (oi.results || []).reverse()
  };
}

async function hist(env, url) {
  const symbol = (url.searchParams.get('symbol') || 'BTC').toUpperCase();
  const field = url.searchParams.get('field') || 'last';
  const since = Number(url.searchParams.get('since') || 0);
  const table = field === 'oi_usd' ? 'oi_hist' : 'quote_hist';
  const col = field === 'oi_usd' ? 'SUM(oi_usd) AS v' : 'AVG(last) AS v';
  const { results } = await env.DB.prepare(
    `SELECT ts, ${col} FROM ${table} WHERE symbol = ? AND ts >= ? GROUP BY ts ORDER BY ts ASC LIMIT 2000`).bind(symbol, since).all();
  return { symbol, field, points: results || [] };
}

async function alerts(env, url) {
  const limit = Math.min(Number(url.searchParams.get('limit') || 50), 200);
  const { results } = await env.DB.prepare(
    'SELECT ts, rule, symbol, severity, message, value, threshold FROM alerts ORDER BY ts DESC LIMIT ?').bind(limit).all();
  return { as_of: Date.now(), count: (results || []).length, alerts: results || [] };
}

// ---------------- ingestion tick ----------------
async function runIngest(env) {
  const now = Date.now();
  const t0 = Date.now();
  const { records, runs } = await ingestAll(now);

  // The free D1 plan meters rows written, so we store the names that trade, not all 5,000.
  const perpVol = new Map();
  for (const r of records) if (r.market === 'perp' && r.vol_usd) perpVol.set(r.symbol, (perpVol.get(r.symbol) || 0) + r.vol_usd);
  const keep = new Set([...perpVol.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([s]) => s));
  const kept = records.filter((r) => keep.has(r.symbol));

  // latest legs: one row per venue/market/symbol
  const stmts = [];
  for (const r of kept) {
    if (!r.market) continue; // funding-only rows handled below
    stmts.push(env.DB.prepare(
      `INSERT INTO quotes (venue, market, symbol, last, bid, ask, mark, vol_usd, funding, next_funding_ms, oi_usd, ts, seen, quote_ccy)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(venue, market, symbol) DO UPDATE SET
         last=excluded.last, bid=excluded.bid, ask=excluded.ask, mark=excluded.mark,
         vol_usd=excluded.vol_usd, funding=COALESCE(excluded.funding, quotes.funding),
         next_funding_ms=COALESCE(excluded.next_funding_ms, quotes.next_funding_ms),
         oi_usd=COALESCE(excluded.oi_usd, quotes.oi_usd), ts=excluded.ts, seen=excluded.seen,
         quote_ccy=excluded.quote_ccy`
    ).bind(r.venue, r.market, r.symbol, r.last ?? null, r.bid ?? null, r.ask ?? null, r.mark ?? null,
      r.vol_usd ?? null, r.funding ?? null, r.next_funding_ms ?? null, r.oi_usd ?? null, r.ts ?? now, now, r.quote_ccy ?? null));
  }
  // funding-only rows patch the perp leg
  for (const r of kept) {
    if (r.market) continue;
    stmts.push(env.DB.prepare(
      'UPDATE quotes SET funding = ?, next_funding_ms = ? WHERE venue = ? AND market = ? AND symbol = ?'
    ).bind(r.rate ?? null, r.next_funding_ms ?? null, r.venue, 'perp', r.symbol));
  }

  // history every 15 minutes, top names only, to stay inside the free write limit
  const minute = new Date(now).getUTCMinutes();
  const writeHist = minute % 15 < 5;
  if (writeHist) {
    const top = [...kept].filter((r) => r.market && r.vol_usd).sort((a, b) => b.vol_usd - a.vol_usd).slice(0, 120);
    for (const r of top) {
      stmts.push(env.DB.prepare(
        'INSERT OR REPLACE INTO quote_hist (ts, venue, market, symbol, last, vol_usd) VALUES (?,?,?,?,?,?)'
      ).bind(Math.floor(now / 60000) * 60000, r.venue, r.market, r.symbol, r.last ?? null, r.vol_usd ?? null));
      if (r.oi_usd !== null && r.oi_usd !== undefined && r.market === 'perp') {
        stmts.push(env.DB.prepare(
          'INSERT OR REPLACE INTO oi_hist (ts, venue, symbol, oi_usd) VALUES (?,?,?,?)'
        ).bind(Math.floor(now / 60000) * 60000, r.venue, r.symbol, r.oi_usd));
      }
    }
  }
  for (const r of runs) {
    stmts.push(env.DB.prepare('INSERT INTO runs (ts, venue, ok, rows, ms, err) VALUES (?,?,?,?,?,?)')
      .bind(r.ts, r.venue, r.ok, r.rows, r.ms, r.err));
  }
  // housekeeping: a leg nobody has refreshed for longer than the dead window is not data,
  // it is a stale row that would keep a dead venue in the provenance list forever.
  stmts.push(env.DB.prepare('DELETE FROM quotes WHERE seen < ?').bind(now - 1200000));

  // alerts
  const { results: ruleRows } = await env.DB.prepare('SELECT * FROM rules WHERE enabled = 1').all();
  const { results: latest } = await env.DB.prepare('SELECT * FROM quotes').all();
  const boardNow = computeBoard(latest || [], now);
  const fired = evaluateRules(ruleRows || [], boardNow, now);
  for (const a of fired) {
    stmts.push(env.DB.prepare(
      'INSERT OR IGNORE INTO alerts (ts, rule, symbol, severity, message, value, threshold, dedupe) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(a.ts, a.rule, a.symbol, a.severity, a.message, a.value, a.threshold, a.dedupe));
  }

  // D1 batch limit is generous; chunk to stay safe
  for (let i = 0; i < stmts.length; i += 200) {
    await env.DB.batch(stmts.slice(i, i + 200));
  }
  return {
    ok: true, ts: now, ms: Date.now() - t0,
    venues: runs.map((r) => ({ venue: r.venue, ok: !!r.ok, rows: r.rows, ms: r.ms, err: r.err })),
    quotes: kept.filter((r) => r.market).length,
    hist_written: writeHist,
    alerts_fired: fired.length,
    statements: stmts.length
  };
}
