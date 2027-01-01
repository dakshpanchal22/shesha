// Local preview server: same engine, live venues, no storage.
// It exists so the terminal can be built and screenshotted against real data
// before the Worker and D1 are deployed. Nothing here is the production path.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestAll, candles } from '../worker/src/venues.js';
import { computeBoard, venueDeviations } from '../worker/src/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', 'terminal');
const PORT = Number(process.env.PORT || 8787);

let cache = { at: 0, rows: [], runs: [], symbols: [] };
async function snap() {
  if (Date.now() - cache.at < 30000) return cache;
  const r = await ingestAll(Date.now());
  cache = { at: Date.now(), rows: r.records, runs: r.runs, symbols: r.symbols };
  return cache;
}

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/v1/health') {
      const s = await snap();
      return send(res, 200, {
        status: 'ok', generated_at: new Date().toISOString(), storage: 'local preview (no D1)',
        layers: { ingestion: s.runs.map((r) => ({ venue: r.venue, ok: !!r.ok, rows: r.rows, ms: r.ms, err: r.err })) }
      });
    }
    if (url.pathname === '/v1/board') {
      const s = await snap();
      const now = Date.now();
      const minVol = Number(url.searchParams.get('min_vol') || 300000);
      const limit = Math.min(Number(url.searchParams.get('limit') || 60), 300);
      const rows = computeBoard(s.rows, now).filter((r) => (r.vol_usd || 0) >= minVol).slice(0, limit);
      return send(res, 200, { generated_at: new Date(now).toISOString(), count: rows.length, rows });
    }
    if (url.pathname === '/v1/sym') {
      const symbol = (url.searchParams.get('symbol') || 'BTC').toUpperCase();
      const s = await snap();
      const now = Date.now();
      const board = computeBoard(s.rows, now);
      const row = board.find((r) => r.symbol === symbol) || null;
      return send(res, 200, { generated_at: new Date(now).toISOString(), symbol, row, deviations: venueDeviations(row) });
    }
    if (url.pathname === '/v1/candles') {
      const c = await candles(url.searchParams.get('venue') || 'okx', (url.searchParams.get('symbol') || 'BTC').toUpperCase(),
        url.searchParams.get('tf') || '1m', Number(url.searchParams.get('limit') || 240));
      return send(res, 200, { candles: c });
    }
    // static
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'not found', 'text/plain');
    const ext = path.extname(file);
    const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.js' ? 'text/javascript; charset=utf-8' : ext === '.css' ? 'text/css; charset=utf-8' : 'application/octet-stream';
    return send(res, 200, fs.readFileSync(file), type);
  } catch (e) {
    return send(res, 500, { error: String(e && e.message || e) });
  }
}).listen(PORT, () => console.log('dev server on http://localhost:' + PORT));
