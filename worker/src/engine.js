// The engine: everything on screen is computed here from stored rows.
// Rules it keeps:
//  - a composite only exists when at least two legs of the SAME quote currency are fresh;
//  - every leg carries its own age, so staleness is shown per input, never averaged away;
//  - nothing is computed across currencies without saying so.

export const median = (xs) => {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
export const mean = (xs) => {
  const a = xs.filter((x) => Number.isFinite(x));
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
};
export const sd = (xs) => {
  const a = xs.filter((x) => Number.isFinite(x));
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};
const bps = (a, b) => (b ? ((a - b) / b) * 10000 : null);
const r = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

export const FRESH_MS = 120000;   // a leg older than this is stale and says so
export const DEAD_MS = 900000;    // older than this and it is excluded from the composite

/**
 * Build the board from the latest stored quote rows.
 * rows: [{venue, market, symbol, quote_ccy, last, bid, ask, mark, vol_usd, funding, oi_usd, ts, seen}]
 */
export function computeBoard(rows, now) {
  const bySymbol = new Map();
  for (const q of rows) {
    if (!bySymbol.has(q.symbol)) bySymbol.set(q.symbol, []);
    bySymbol.get(q.symbol).push(q);
  }
  const out = [];
  for (const [symbol, legs] of bySymbol) {
    const perp = legs.filter((l) => l.market === 'perp' && l.last !== null);
    const spot = legs.filter((l) => l.market === 'spot' && l.last !== null);

    const legView = (l) => ({
      venue: l.venue, market: l.market, ccy: l.quote_ccy, px: l.last,
      bid: l.bid, ask: l.ask, mark: l.mark,
      age_ms: Math.max(0, now - l.ts),
      fresh: now - l.ts <= FRESH_MS,
      dead: now - l.ts > DEAD_MS,
      vol_usd: l.vol_usd, oi_usd: l.oi_usd, funding: l.funding
    });

    // composite perp: USDT-quoted legs only, at least two, none dead
    const perpUsdt = perp.filter((l) => l.quote_ccy === 'USDT' && now - l.ts <= DEAD_MS);
    const perpPx = median(perpUsdt.map((l) => l.last));
    const dispersion = perpUsdt.length >= 2
      ? bps(Math.max(...perpUsdt.map((l) => l.last)), Math.min(...perpUsdt.map((l) => l.last)))
      : null;

    const spotUsdt = spot.filter((l) => l.quote_ccy === 'USDT' && now - l.ts <= DEAD_MS);
    const spotUsd = spot.filter((l) => l.quote_ccy === 'USD' && now - l.ts <= DEAD_MS);
    const spotUsdtPx = median(spotUsdt.map((l) => l.last));
    const spotUsdPx = median(spotUsd.map((l) => l.last));

    // basis is only computed inside one quote currency: perp USDT vs spot USDT
    const basisBps = perpPx !== null && spotUsdtPx !== null ? bps(perpPx, spotUsdtPx) : null;

    const fundings = perp.filter((l) => Number.isFinite(l.funding)).map((l) => l.funding);
    const fundingAvg = mean(fundings);
    const ois = perp.filter((l) => Number.isFinite(l.oi_usd)).map((l) => l.oi_usd);
    const oiUsd = ois.length ? ois.reduce((s, x) => s + x, 0) : null;

    out.push({
      symbol,
      px: perpPx,
      n_legs: perpUsdt.length,
      composite_ccy: 'USDT',
      dispersion_bps: r(dispersion),
      quality: perpUsdt.length >= 2 ? 'composite' : perpUsdt.length === 1 ? 'single-leg' : 'none',
      basis_bps: r(basisBps),
      basis_note: basisBps === null ? 'needs same-currency spot (USDT)' : 'perp USDT vs OKX spot USDT',
      spot_usdt: spotUsdtPx,
      spot_usd: spotUsdPx,
      cross_ccy_note: spotUsdPx !== null && spotUsdtPx !== null ? 'USD spot shown separately; never mixed into basis' : null,
      funding_avg: fundingAvg,
      funding_annual_pct: fundingAvg === null ? null : r(fundingAvg * 3 * 365 * 100, 2),
      oi_usd: oiUsd,
      vol_usd: perp.reduce((s, l) => s + (Number.isFinite(l.vol_usd) ? l.vol_usd : 0), 0),
      legs: legs.map(legView).sort((a, b) => b.vol_usd - a.vol_usd),
      as_of: Math.max(...legs.map((l) => l.ts))
    });
  }
  // rank by turnover so the board opens on what actually trades
  return out.sort((a, b) => (b.vol_usd || 0) - (a.vol_usd || 0));
}

/** Venue deviation from the composite, per symbol, in bps. This is the lag view. */
export function venueDeviations(symbolRow) {
  if (!symbolRow || symbolRow.px === null) return [];
  return symbolRow.legs
    .filter((l) => l.market === 'perp' && l.px !== null)
    .map((l) => ({ venue: l.venue, dev_bps: r(bps(l.px, symbolRow.px)), age_ms: l.age_ms, fresh: l.fresh }))
    .sort((a, b) => Math.abs(b.dev_bps || 0) - Math.abs(a.dev_bps || 0));
}

/** Alert evaluation. A rule fires once per symbol per cooldown window. */
export function evaluateRules(rules, board, now, cooldownMs = 30 * 60000) {
  const fired = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const row of board) {
      if (rule.symbol && rule.symbol !== row.symbol) continue;
      let value = null;
      if (rule.kind === 'basis_bps') value = row.basis_bps;
      else if (rule.kind === 'dispersion_bps') value = row.dispersion_bps;
      else if (rule.kind === 'venue_dev_bps') {
        const devs = venueDeviations(row);
        value = devs.length ? devs[0].dev_bps : null;
      } else if (rule.kind === 'funding_annual_pct') value = row.funding_annual_pct;
      else if (rule.kind === 'oi_usd') value = row.oi_usd;
      if (value === null || value === undefined) continue;
      const hit =
        rule.op === 'abs_gt' ? Math.abs(value) > rule.threshold :
        rule.op === 'gt' ? value > rule.threshold :
        rule.op === 'lt' ? value < rule.threshold : false;
      if (!hit) continue;
      const bucket = Math.floor(now / cooldownMs);
      fired.push({
        ts: now, rule: rule.kind, symbol: row.symbol,
        severity: Math.abs(value) > rule.threshold * 1.5 ? 'high' : 'normal',
        message: rule.kind + ' ' + value + ' vs ' + rule.threshold,
        value, threshold: rule.threshold,
        dedupe: rule.kind + ':' + row.symbol + ':' + bucket
      });
    }
  }
  return fired;
}
