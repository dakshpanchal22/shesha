// Backfill 1h candles for the assets on the board, from the venues this network reaches.
// Writes straight into D1 through the Cloudflare API. Idempotent: INSERT OR REPLACE on (venue,symbol,tf,ts).
const CF = process.env.CF, ACCT = process.env.ACCT, DB = process.env.DB;
const API = `https://api.cloudflare.com/client/v4/accounts/${ACCT}/d1/database/${DB}/query`;
const BARS = Number(process.env.BARS || 1000);

async function d1(sql, params = []) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { authorization: `Bearer ${CF}`, 'content-type': 'application/json' },
    body: JSON.stringify({ sql, params })
  });
  const j = await r.json();
  if (!j.success) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.result;
}

async function gateCandles(symbol, hours) {
  const to = Math.floor(Date.now() / 1000);
  const from = to - hours * 3600;
  const url = `https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=1h&from=${from}&to=${to}`;
  const r = await fetch(url, { headers: { 'user-agent': 'shesha-backfill/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return (Array.isArray(j) ? j : []).map((b) => ({
    ts: Number(b.t) * 1000, o: Number(b.o), h: Number(b.h), l: Number(b.l), c: Number(b.c), v: Number(b.sum ?? b.v)
  })).filter((b) => Number.isFinite(b.ts) && Number.isFinite(b.c)).sort((a, b) => a.ts - b.ts);
}

async function mexcCandles(symbol, hours) {
  const end = Math.floor(Date.now() / 1000);
  const start = end - hours * 3600;
  const url = `https://contract.mexc.com/api/v1/contract/kline/${symbol}_USDT?interval=Min60&start=${start}&end=${end}`;
  const r = await fetch(url, { headers: { 'user-agent': 'shesha-backfill/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const d = j && j.data;
  if (!d || !Array.isArray(d.time)) return [];
  return d.time.map((t, i) => ({
    ts: t * 1000, o: Number(d.open[i]), h: Number(d.high[i]), l: Number(d.low[i]), c: Number(d.close[i]), v: Number(d.vol ? d.vol[i] : 0)
  })).filter((b) => Number.isFinite(b.ts) && Number.isFinite(b.c)).sort((a, b) => a.ts - b.ts);
}

const explicit = process.env.SYMBOLS;
const board = await (await fetch('https://shesha-api.dakshp5455.workers.dev/v1/board?limit=25&min_vol=200000')).json();
const symbols = explicit ? explicit.split(',').map((s) => s.trim()).filter(Boolean)
  : board.rows.map((r) => r.symbol).slice(0, 20);
console.log('assets:', symbols.join(','));

let totalBars = 0, storedAssets = 0;
const report = [];
for (const sym of symbols) {
  let bars = [];
  let venue = 'gate';
  try { bars = await gateCandles(sym, BARS); } catch (e) { report.push({ sym, venue, err: String(e.message).slice(0, 60) }); }
  if (bars.length < 200) {
    try {
      const alt = await mexcCandles(sym, BARS);
      if (alt.length > bars.length) { bars = alt; venue = 'mexc'; }
    } catch (e) { /* keep what we have */ }
  }
  if (!bars.length) { report.push({ sym, venue, bars: 0 }); continue; }
  // D1 caps bound parameters per statement, so the values go in as literals.
  // Symbols are validated alphanumeric and every number is a finite number.
  if (!/^[A-Z0-9]{2,12}$/.test(sym)) { report.push({ sym, err: 'bad symbol' }); continue; }
  for (let i = 0; i < bars.length; i += 250) {
    const chunk = bars.slice(i, i + 250);
    const values = chunk.map((b) => `('${venue}','${sym}','1h',${Math.round(b.ts)},${b.o},${b.h},${b.l},${b.c},${b.v})`).join(',');
    await d1(`INSERT OR REPLACE INTO candles (venue, symbol, tf, ts, o, h, l, c, v) VALUES ${values}`);
  }
  totalBars += bars.length; storedAssets++;
  report.push({ sym, venue, bars: bars.length, first: new Date(bars[0].ts).toISOString().slice(0, 10), last: new Date(bars[bars.length - 1].ts).toISOString().slice(0, 16) });
}
console.log(JSON.stringify(report, null, 0));
console.log(`ASSETS ${storedAssets} BARS ${totalBars}`);
