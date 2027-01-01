// Ingestion: one normalised record shape for every venue.
// Every record says where it came from, what currency it is quoted in, and when
// the venue itself stamped it. Nothing is inferred at this layer.

const UA = { 'user-agent': 'shesha-terminal/2.0 (+https://github.com/dakshpanchal22/shesha)' };

async function jget(url, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.replace(/\?.*/, ''));
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const rec = (o) => o; // documentation aid

// ---------------- OKX: perps, spot, open interest ----------------
export async function okx(now, perpSymbols) {
  const out = [];
  const [perp, spot, oi] = await Promise.all([
    jget('https://www.okx.com/api/v5/market/tickers?instType=SWAP'),
    jget('https://www.okx.com/api/v5/market/tickers?instType=SPOT'),
    jget('https://www.okx.com/api/v5/public/open-interest?instType=SWAP')
  ]);
  const oiBy = new Map();
  for (const d of (oi && oi.data) || []) oiBy.set(d.instId, num(d.oiCcy));
  for (const d of (perp && perp.data) || []) {
    if (!d.instId.endsWith('-USDT-SWAP')) continue;
    const symbol = d.instId.split('-')[0];
    if (perpSymbols && !perpSymbols.includes(symbol)) continue;
    const last = num(d.last);
    const oiCcy = oiBy.get(d.instId);
    out.push(rec({
      venue: 'okx', market: 'perp', symbol, quote_ccy: 'USDT',
      last, bid: num(d.bidPx), ask: num(d.askPx), mark: num(d.markPx),
      vol_usd: (num(d.volCcy24h) ?? 0) * (last ?? 0),
      oi_usd: oiCcy === null || oiCcy === undefined ? null : oiCcy * (last ?? 0),
      ts: num(d.ts) || now
    }));
  }
  for (const d of (spot && spot.data) || []) {
    if (!d.instId.endsWith('-USDT')) continue;
    const symbol = d.instId.split('-')[0];
    if (perpSymbols && !perpSymbols.includes(symbol)) continue;
    const last = num(d.last);
    out.push(rec({
      venue: 'okx', market: 'spot', symbol, quote_ccy: 'USDT',
      last, bid: num(d.bidPx), ask: num(d.askPx), mark: null,
      vol_usd: (num(d.volCcy24h) ?? 0) * (last ?? 0),
      oi_usd: null, ts: num(d.ts) || now
    }));
  }
  return out;
}

export async function okxFunding(symbols, now) {
  const out = [];
  for (const s of symbols) {
    try {
      const d = await jget('https://www.okx.com/api/v5/public/funding-rate?instId=' + s + '-USDT-SWAP', 6000);
      const row = d && d.data && d.data[0];
      if (!row) continue;
      out.push({
        venue: 'okx', symbol: s, rate: num(row.fundingRate),
        next_funding_ms: num(row.nextFundingTime), ts: num(row.ts) || now
      });
    } catch (e) { /* one symbol failing must not kill the tick */ }
  }
  return out;
}

export async function okxFundingHistory(symbol, limit = 100) {
  const d = await jget('https://www.okx.com/api/v5/public/funding-rate-history?instId=' + symbol + '-USDT-SWAP&limit=' + limit, 10000);
  return ((d && d.data) || []).map((r) => ({
    venue: 'okx', symbol, ts: num(r.fundingTime), rate: num(r.fundingRate), realized: 1
  })).filter((r) => r.ts && r.rate !== null);
}

// ---------------- Bitget: perps ----------------
export async function bitget(now, perpSymbols) {
  const d = await jget('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES');
  const out = [];
  for (const t of (d && d.data) || []) {
    if (!t.symbol || !t.symbol.endsWith('USDT')) continue;
    const symbol = t.symbol.slice(0, -4);
    if (perpSymbols && !perpSymbols.includes(symbol)) continue;
    const last = num(t.lastPr);
    const usdVol = num(t.usdtVolume);
    out.push(rec({
      venue: 'bitget', market: 'perp', symbol, quote_ccy: 'USDT',
      last, bid: num(t.bidPr), ask: num(t.askPr), mark: num(t.markPrice),
      vol_usd: usdVol !== null ? usdVol : (num(t.quoteVolume) ?? 0),
      oi_usd: (num(t.holdingAmount) ?? 0) * (last ?? 0) || null,
      funding: num(t.fundingRate), ts: num(t.ts) || now
    }));
  }
  return out;
}

// ---------------- Gate: perps ----------------
export async function gate(now, perpSymbols) {
  const d = await jget('https://api.gateio.ws/api/v4/futures/usdt/tickers');
  const out = [];
  for (const t of (Array.isArray(d) ? d : [])) {
    if (!t.contract || !t.contract.endsWith('_USDT')) continue;
    const symbol = t.contract.split('_')[0];
    if (perpSymbols && !perpSymbols.includes(symbol)) continue;
    const last = num(t.last);
    out.push(rec({
      venue: 'gate', market: 'perp', symbol, quote_ccy: 'USDT',
      last, bid: num(t.highest_bid), ask: num(t.lowest_ask), mark: num(t.mark_price),
      vol_usd: num(t.volume_24h_settle) ?? 0,
      oi_usd: null, // Gate publishes open interest in contracts; the multiplier is not in this feed, so we do not show a number we cannot defend
      funding: num(t.funding_rate), ts: num(t.t) ? num(t.t) * 1000 : now
    }));
  }
  return out;
}

// ---------------- Kraken: spot, USD quoted (explicitly labelled) ----------------
const KRAKEN_PAIRS = {
  BTC: 'XBTUSD', ETH: 'ETHUSD', SOL: 'SOLUSD', XRP: 'XRPUSD', ADA: 'ADAUSD',
  DOGE: 'XDGUSD', LINK: 'LINKUSD', AVAX: 'AVAXUSD', LTC: 'LTCUSD', BCH: 'BCHUSD'
};

export async function kraken(now, symbols) {
  const pairs = symbols.filter((s) => KRAKEN_PAIRS[s]).map((s) => KRAKEN_PAIRS[s]);
  if (!pairs.length) return [];
  const d = await jget('https://api.kraken.com/0/public/Ticker?pair=' + pairs.join(','), 9000);
  const res = (d && d.result) || {};
  const out = [];
  for (const s of symbols) {
    const pair = KRAKEN_PAIRS[s];
    if (!pair) continue;
    const key = Object.keys(res).find((k) => k === pair || k.endsWith(pair.replace(/^X/, '')) || k.includes(pair));
    const t = key ? res[key] : null;
    if (!t) continue;
    const last = num(t.c && t.c[0]);
    const volBase = num(t.v && t.v[1]);
    const vwap = num(t.p && t.p[1]);
    out.push(rec({
      venue: 'kraken', market: 'spot', symbol: s, quote_ccy: 'USD',
      last, bid: num(t.b && t.b[0]), ask: num(t.a && t.a[0]), mark: null,
      vol_usd: volBase !== null && vwap !== null ? volBase * vwap : 0,
      oi_usd: null, ts: now
    }));
  }
  return out;
}

// ---------------- candles (chart data, proxied so the browser never hits a venue directly) ----------------
export async function candles(venue, symbol, tf, limit) {
  if (venue === 'okx') {
    const bar = tf === '1d' ? '1D' : tf === '1h' ? '1H' : tf === '15m' ? '15m' : '1m';
    const d = await jget('https://www.okx.com/api/v5/market/candles?instId=' + symbol + '-USDT-SWAP&bar=' + bar + '&limit=' + Math.min(limit, 300));
    return ((d && d.data) || []).map((r) => ({ t: num(r[0]), o: num(r[1]), h: num(r[2]), l: num(r[3]), c: num(r[4]), v: num(r[5]) }))
      .filter((c) => c.t && c.c !== null).sort((a, b) => a.t - b.t);
  }
  if (venue === 'bitget') {
    const gran = tf === '1d' ? '1D' : tf === '1h' ? '1H' : tf === '15m' ? '15m' : '1m';
    const d = await jget('https://api.bitget.com/api/v2/mix/market/candles?symbol=' + symbol + 'USDT&productType=USDT-FUTURES&granularity=' + gran + '&limit=' + Math.min(limit, 200));
    return ((d && d.data) || []).map((r) => ({ t: num(r[0]), o: num(r[1]), h: num(r[2]), l: num(r[3]), c: num(r[4]), v: num(r[5]) }))
      .filter((c) => c.t && c.c !== null).sort((a, b) => a.t - b.t);
  }
  if (venue === 'gate') {
    const iv = tf === '1d' ? '1d' : tf === '1h' ? '1h' : tf === '15m' ? '15m' : '1m';
    const d = await jget('https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=' + symbol + '_USDT&interval=' + iv + '&limit=' + Math.min(limit, 300));
    return (Array.isArray(d) ? d : []).map((r) => ({ t: num(r.t) * 1000, o: num(r.o), h: num(r.h), l: num(r.l), c: num(r.c), v: num(r.v) }))
      .filter((c) => c.t && c.c !== null).sort((a, b) => a.t - b.t);
  }
  throw new Error('unknown venue ' + venue);
}

// ---------------- orchestration ----------------
export async function ingestAll(now) {
  const runs = [];
  const records = [];
  const stage = async (name, fn) => {
    const t0 = Date.now();
    try {
      const rows = await fn();
      records.push(...rows);
      runs.push({ venue: name, ok: 1, rows: rows.length, ms: Date.now() - t0, err: null, ts: now });
      return rows;
    } catch (e) {
      runs.push({ venue: name, ok: 0, rows: 0, ms: Date.now() - t0, err: String(e && e.message || e).slice(0, 200), ts: now });
      return [];
    }
  };

  // Universe: every USDT perp OKX lists. Ranking happens in the engine, not here.
  const okxRows = await stage('okx', () => okx(now, null));
  const symbols = [...new Set(okxRows.filter((r) => r.market === 'perp').map((r) => r.symbol))];

  await stage('bitget', () => bitget(now, symbols));
  await stage('gate', () => gate(now, symbols));
  await stage('kraken', () => kraken(now, symbols));
  await stage('okx-funding', () => okxFunding(symbols.slice(0, 12), now));

  return { records, runs, symbols };
}
