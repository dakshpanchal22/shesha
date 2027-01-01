// Layer 2: the engine. Every number the terminal shows is computed here, from stored rows.
//
// The four rules this file exists to keep, taken from docs/DATA.md:
//  1. quality is a KIND label, never a freshness claim. Freshness is counted and shown.
//  2. a composite states how many of its legs are fresh and how many are delayed.
//  3. currencies are never mixed. A composite is built inside one quote currency.
//  4. a venue with no timestamp is marked as such and counted separately.

// The collector ticks every 5 minutes. A freshness window shorter than the tick would make a
// healthy board read degraded between ticks, which trains the reader to ignore the warning.
// So the window sits just over one tick, and anything older than three ticks leaves the composite.
export const FRESH_MS = 390000;   // 6.5 min: one tick plus slack
export const DEAD_MS = 1200000;   // 20 min: excluded from the composite, still listed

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
const rnd = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

const FEED = {
  okx: (m, s) => `okx.${m}`,
  bitget: () => 'bitget.perp',
  gate: () => 'gate.perp',
  kraken: () => 'kraken.spot'
};

function legView(l, now, compositePx) {
  const venueTs = l.ts;
  const receivedTs = l.seen || now;
  const ageMs = Math.max(0, now - (venueTs || receivedTs));
  return {
    feed_id: (FEED[l.venue] || ((m) => `${l.venue}.${m}`))(l.market, l.symbol),
    venue: l.venue,
    venue_symbol: l.venue_symbol || l.symbol,
    market: l.market,
    ccy: l.quote_ccy,
    price: l.last,
    bid: l.bid, ask: l.ask, mark: l.mark,
    venue_ts: iso(venueTs),
    received_ts: iso(receivedTs),
    latency_ms: Number.isFinite(venueTs) ? receivedTs - venueTs : null,
    age_ms: ageMs,
    quality: ageMs <= FRESH_MS ? 'real-time' : 'delayed',
    licence_tag: 'public',
    vol_usd: l.vol_usd,
    oi_usd: l.oi_usd,
    funding: l.funding,
    dev_bps: compositePx !== null && l.last !== null ? rnd(bps(l.last, compositePx)) : null
  };
}

/**
 * rows: latest stored legs (DB rows: venue, market, symbol, last, bid, ask, mark, vol_usd,
 * funding, oi_usd, ts (venue time), seen (received time), quote_ccy)
 */
export function computeBoard(rows, now) {
  const bySymbol = new Map();
  for (const q of rows) {
    if (!q.market) continue;
    if (!bySymbol.has(q.symbol)) bySymbol.set(q.symbol, []);
    bySymbol.get(q.symbol).push(q);
  }
  const out = [];
  for (const [symbol, legs] of bySymbol) {
    const ccyOf = (l) => l.quote_ccy || (l.venue === 'kraken' || l.venue === 'coinbase' ? 'USD' : 'USDT');
    for (const l of legs) l.quote_ccy = ccyOf(l);
    const perp = legs.filter((l) => l.market === 'perp' && l.last !== null && now - (l.ts || l.seen) <= DEAD_MS);
    const spotUsdt = legs.filter((l) => l.market === 'spot' && l.quote_ccy === 'USDT' && l.last !== null && now - (l.ts || l.seen) <= DEAD_MS);
    const spotUsd = legs.filter((l) => l.market === 'spot' && l.quote_ccy === 'USD' && l.last !== null && now - (l.ts || l.seen) <= DEAD_MS);

    const perpPx = median(perp.map((l) => l.last));
    const freshLegs = perp.filter((l) => now - (l.ts || l.seen) <= FRESH_MS).length;
    const staleLegs = perp.length - freshLegs;
    const noTsLegs = perp.filter((l) => !Number.isFinite(l.ts)).length;

    const dispersion = perp.length >= 2
      ? bps(Math.max(...perp.map((l) => l.last)), Math.min(...perp.map((l) => l.last)))
      : null;

    const spotUsdtPx = median(spotUsdt.map((l) => l.last));
    const spotUsdPx = median(spotUsd.map((l) => l.last));
    const basisBps = perpPx !== null && spotUsdtPx !== null ? bps(perpPx, spotUsdtPx) : null;

    const fundings = perp.filter((l) => Number.isFinite(l.funding)).map((l) => l.funding);
    const fundingAvg = mean(fundings);
    const ois = perp.filter((l) => Number.isFinite(l.oi_usd)).map((l) => l.oi_usd);

    const quality = perp.length >= 2 ? 'composite' : perp.length === 1 ? 'single-leg' : 'none';
    // the summary states the weakness instead of hiding it (docs/DATA.md defects 1, 2, 4)
    const degraded = quality !== 'composite' || freshLegs < 2 || staleLegs > 0 || noTsLegs > 0;
    const reasons = [];
    if (quality !== 'composite') reasons.push('fewer than two live perp legs');
    if (perp.length >= 2 && freshLegs < 2) reasons.push('fewer than two fresh legs');
    if (staleLegs > 0) reasons.push(`${staleLegs} of ${perp.length} legs delayed`);
    if (noTsLegs > 0) reasons.push(`${noTsLegs} leg(s) publish no venue timestamp`);

    out.push({
      asset: symbol + '/USDT',
      symbol,
      price: perpPx,
      quality,
      degraded,
      degraded_reason: reasons.length ? reasons.join('; ') : null,
      fresh_legs: freshLegs,
      stale_legs: staleLegs,
      total_legs: perp.length,
      dispersion_bps: rnd(dispersion),
      basis_bps: rnd(basisBps),
      basis_note: basisBps === null ? 'no same-currency spot leg' : 'perp USDT vs spot USDT',
      spot_usdt: spotUsdtPx,
      spot_usd: spotUsdPx,
      cross_ccy_note: spotUsdPx !== null ? 'USD spot shown separately, never mixed into basis' : null,
      funding_avg: fundingAvg,
      funding_annual_pct: fundingAvg === null ? null : rnd(fundingAvg * 3 * 365 * 100, 2),
      oi_usd: ois.length ? ois.reduce((s, x) => s + x, 0) : null,
      vol_usd: perp.reduce((s, l) => s + (Number.isFinite(l.vol_usd) ? l.vol_usd : 0), 0),
      generated_at: iso(now),
      computed_at: iso(now),
      stalest_ms: perp.length ? Math.max(...perp.map((l) => now - (l.ts || l.seen))) : null,
      provenance: legs.map((l) => legView(l, now, perpPx))
        .sort((a, b) => (a.market === b.market ? (b.vol_usd || 0) - (a.vol_usd || 0) : a.market === 'perp' ? -1 : 1))
    });
  }
  return out.sort((a, b) => (b.vol_usd || 0) - (a.vol_usd || 0));
}

export function venueDeviations(row) {
  if (!row) return [];
  return row.provenance
    .filter((l) => l.market === 'perp' && l.price !== null)
    .map((l) => ({ venue: l.venue, dev_bps: l.dev_bps, age_ms: l.age_ms, quality: l.quality }))
    .sort((a, b) => Math.abs(b.dev_bps || 0) - Math.abs(a.dev_bps || 0));
}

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
        const d = venueDeviations(row);
        value = d.length ? d[0].dev_bps : null;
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
        message: `${row.asset} ${rule.kind} ${value} beyond ${rule.threshold}`,
        value, threshold: rule.threshold,
        dedupe: `${rule.kind}:${row.symbol}:${bucket}`
      });
    }
  }
  return fired;
}
