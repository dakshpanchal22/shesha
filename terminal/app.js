// Krypto Shesha terminal. Vanilla JS, no framework, no build step.
// Every number rendered here comes from /v1 and carries the source stamp it arrived with.

const API = new URLSearchParams(location.search).get('api')
  || (location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? ''
    : (localStorage.getItem('shesha.api') || 'https://shesha-api.dakshp5455.workers.dev'));

const S = {
  screen: 'MKT', symbol: 'BTC', tf: '1m', venue: 'gate',
  board: null, boardAt: 0, sym: null, symAt: 0, sort: { key: 'vol_usd', dir: -1 },
  err: null
};

const $ = (id) => document.getElementById(id);
const num = (v, d = 2) => (Number.isFinite(v) ? v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
// prices keep four significant figures at any scale; a $0.00001234 token is not "0.00"
const px = (v) => {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const d = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.1 ? 4 : a >= 0.01 ? 5 : a >= 0.001 ? 6 : 8;
  return v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
};
const pct = (v, d = 2) => (Number.isFinite(v) ? (v >= 0 ? '+' : '') + v.toFixed(d) : '—');
const age = (ms) => (!Number.isFinite(ms) ? '—' : ms < 1000 ? ms + 'ms' : ms < 60000 ? (ms / 1000).toFixed(0) + 's' : (ms / 60000).toFixed(1) + 'm');
const money = (v) => {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(0) + 'K';
  return v.toFixed(0);
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const dot = (q) => `<span class="dot ${q === 'real-time' ? 'fresh' : q === 'delayed' ? 'delayed' : 'none'}"></span>`;

async function api(path) {
  const r = await fetch(API + path, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// ---------------- screens ----------------
const SCREENS = {
  MKT: { title: 'MARKETS', keys: 'F1' },
  DES: { title: 'CONTRACT', keys: 'F2' },
  LAG: { title: 'VENUE LAG', keys: 'F3' },
  OUT: { title: 'CONDITIONAL OUTCOMES', keys: 'F4' },
  SYS: { title: 'SYSTEM', keys: 'F5' },
  DOC: { title: 'DATA COVERAGE', keys: 'F6' }
};

function render() {
  $('hdr-screen').textContent = SCREENS[S.screen] ? SCREENS[S.screen].title : S.screen;
  setConn();
  renderNav();
  const el = $('screen');
  if (S.err) { el.innerHTML = `<div class="empty">${esc(S.err)}</div>`; return; }
  if (S.screen === 'MKT') return renderMKT(el);
  if (S.screen === 'DES') return renderDES(el);
  if (S.screen === 'LAG') return renderLAG(el);
  if (S.screen === 'OUT') return renderOUT(el);
  if (S.screen === 'SYS') return renderSYS(el);
  if (S.screen === 'DOC') return renderDOC(el);
}

function renderMKT(el) {
  const rows = (S.board && S.board.rows) || [];
  if (!rows.length) {
    el.innerHTML = `<div class="empty">
      <div style="color:var(--down);letter-spacing:.14em;margin-bottom:8px">NO DATA</div>
      <div>The collector has not stored a board yet, so there is nothing to show.</div>
      <div id="empty-detail" class="dim" style="margin-top:8px">checking the last ingestion attempt…</div>
    </div>`;
    loadEmptyDetail();
    return;
  }
  const k = S.sort.key, dir = S.sort.dir;
  const sorted = [...rows].sort((a, b) => ((a[k] ?? -1e18) - (b[k] ?? -1e18)) * dir);
  const head = [
    ['symbol', 'ASSET', 'l', 'sym'], ['price', 'LAST', '', 'px'], ['dispersion_bps', 'DISP bps', '', 'disp'],
    ['legs', 'LEGS', '', 'legs'], ['basis_bps', 'BASIS bps', '', 'basis'], ['funding_annual_pct', 'FUND %ann', '', 'fund'],
    ['oi_usd', 'OPEN INT $', '', 'oi'], ['vol_usd', 'VOL 24H $', '', 'vol'], ['age', 'AGE', '', 'age'], ['q', 'Q', '', 'q']
  ];
  const stale = sorted.filter((r) => r.degraded).length;
  const banner = stale
    ? `<div class="banner">${stale} of ${sorted.length} assets are degraded: ${esc((sorted.find((r) => r.degraded) || {}).degraded_reason || 'inputs are stale')}. Rows marked DEG in the Q column are the affected ones.</div>`
    : `<div class="banner ok">All ${sorted.length} assets are clean composites on fresh legs.</div>`;
  el.innerHTML = banner + `<table>
    <thead><tr>${head.map(([key, label, cls, col]) => `<th class="${cls || ''}" data-col="${col}" data-sort="${key}">${label}${S.sort.key === key ? (S.sort.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr></thead>
    <tbody>${sorted.map((r) => {
      const legs = `${r.fresh_legs}/${r.total_legs}`;
      const qcls = r.degraded ? 'warn' : '';
      return `<tr data-sym="${r.symbol}">
        <td class="l" data-col="sym"><span class="sym">${r.symbol}</span><span class="dim">/USDT</span></td>
        <td data-col="px">${px(r.price)}</td>
        <td data-col="disp" class="${Math.abs(r.dispersion_bps || 0) > 10 ? 'amber' : ''}">${num(r.dispersion_bps)}</td>
        <td data-col="legs">${legs}${r.degraded ? ' <span class="tag warn" title="' + esc(r.degraded_reason) + '">!</span>' : ''}</td>
        <td data-col="basis" class="${Math.abs(r.basis_bps || 0) > 15 ? 'amber' : ''}">${num(r.basis_bps)}</td>
        <td data-col="fund" class="${r.funding_annual_pct > 0 ? 'up' : r.funding_annual_pct < 0 ? 'down' : ''}">${num(r.funding_annual_pct)}</td>
        <td data-col="oi">${money(r.oi_usd)}</td>
        <td data-col="vol">${money(r.vol_usd)}</td>
        <td data-col="age" class="dim">${age(r.stalest_ms)}</td>
        <td data-col="q">${r.degraded ? '<span class="tag warn">DEG</span>' : '<span class="tag">OK</span>'}</td>
      </tr>`;
    }).join('')}</tbody></table>`;
  el.querySelectorAll('th[data-sort]').forEach((th) => th.onclick = () => {
    const key = th.dataset.sort;
    if (key === 'legs') { S.sort = { key: 'fresh_legs', dir: S.sort.dir * -1 }; }
    else if (key === 'age') { S.sort = { key: 'stalest_ms', dir: S.sort.dir * -1 }; }
    else if (key === 'q') { S.sort = { key: 'degraded', dir: S.sort.dir * -1 }; }
    else S.sort = { key, dir: S.sort.key === key ? S.sort.dir * -1 : -1 };
    render();
  });
  el.querySelectorAll('tr[data-sym]').forEach((tr) => tr.onclick = () => go('DES', tr.dataset.sym));
  const gen = S.board.generated_at || S.board.as_of;
  $('ftr-src').textContent = `board ${S.board.count} assets · generated ${gen ? new Date(gen).toISOString().replace('T', ' ').slice(0, 19) + 'Z' : '—'} · ${API || 'local'}`;
}

function renderDES(el) {
  const d = S.sym;
  if (!d || !d.row) { el.innerHTML = '<div class="empty">pick an asset on MKT</div>'; return; }
  const r = d.row;
  el.innerHTML = `
    <div class="des">
      <div class="left">
        <div class="quote">
          <span class="asset">${r.symbol}<span class="dim">/USDT</span></span>
          <span class="px">${px(r.price)}</span>
          <span class="tag ${r.degraded ? 'warn' : ''}">${r.quality}${r.degraded ? ' · ' + esc(r.degraded_reason || 'degraded') : ''}</span>
          <span class="dim" style="margin-left:auto">${r.fresh_legs}/${r.total_legs} fresh · stalest ${age(r.stalest_ms)}</span>
        </div>
        <div class="chartbar">
          <span class="dim">CHART</span>
          ${['gate', 'okx'].map((v) => `<button data-venue="${v}" class="${S.venue === v ? 'on' : ''}">${v.toUpperCase()}</button>`).join('')}
          <span style="width:10px"></span>
          ${['1m', '15m', '1h', '1d'].map((t) => `<button data-tf="${t}" class="${S.tf === t ? 'on' : ''}">${t}</button>`).join('')}
          <span class="dim" style="margin-left:auto">VWAP violet · volume bars</span>
        </div>
        <canvas id="chart"></canvas>
        <div class="note">Chart bars are one venue's candles, not the composite price above. Source and timeframe are printed on the chart itself.</div>
      </div>
      <div class="right">
        <div class="panelhd">PROVENANCE <span class="r">${r.provenance.length} legs</span></div>
        <table><thead><tr><th class="l">FEED</th><th>PRICE</th><th>DEV bps</th><th>AGE</th><th>LAT ms</th></tr></thead>
        <tbody>${r.provenance.map((p) => `<tr>
          <td class="l">${dot(p.quality)}${p.venue}.${p.market}<span class="dim"> ${p.ccy}</span></td>
          <td>${px(p.price)}</td>
          <td class="${Math.abs(p.dev_bps || 0) > 10 ? 'amber' : ''}">${num(p.dev_bps)}</td>
          <td class="dim">${age(p.age_ms)}</td>
          <td class="dim">${Number.isFinite(p.latency_ms) ? (p.latency_ms >= 0 ? p.latency_ms + 'ms' : '<span class="violet" title="venue clock is ahead of ours by ' + Math.abs(p.latency_ms) + 'ms">skew +' + Math.abs(p.latency_ms) + 'ms</span>') : '—'}</td>
        </tr>`).join('')}</tbody></table>
        <div class="panelhd">DERIVED <span class="r">computed by the engine</span></div>
        <div class="kv">
          <div class="k">Basis (perp USDT vs spot USDT)</div><div class="v">${num(r.basis_bps)} bps</div>
          <div class="k">Dispersion across legs</div><div class="v">${num(r.dispersion_bps)} bps</div>
          <div class="k">Funding, mean of legs</div><div class="v">${num(r.funding_annual_pct)} % annualised</div>
          <div class="k">Open interest, summed</div><div class="v">${money(r.oi_usd)}</div>
          <div class="k">Spot USDT (same currency)</div><div class="v">${num(r.spot_usdt, 2)}</div>
          <div class="k">Spot USD <span class="dim">(never mixed)</span></div><div class="v">${num(r.spot_usd, 2)}</div>
          <div class="k">Turnover, 24h summed</div><div class="v">${money(r.vol_usd)}</div>
          <div class="k">Generated</div><div class="v dim">${r.generated_at}</div>
        </div>
        <div class="note">${r.degraded ? 'DEGRADED: ' + esc(r.degraded_reason) : 'All legs fresh; composite is a median of ' + r.total_legs + ' legs in USDT.'}</div>
      </div>
    </div>`;
  el.querySelectorAll('[data-venue]').forEach((b) => b.onclick = () => { S.venue = b.dataset.venue; loadChart(); renderDES(el); });
  el.querySelectorAll('[data-tf]').forEach((b) => b.onclick = () => { S.tf = b.dataset.tf; loadChart(); renderDES(el); });
  loadChart();
}

let chart = null;
async function loadChart() {
  const cv = $('chart');
  if (!cv) return;
  if (!chart || chart.cv !== cv) chart = new Chart(cv);
  try {
    const d = await api(`/v1/candles?venue=${S.venue}&symbol=${S.symbol}&tf=${S.tf}&limit=240`);
    chart.setData(d.candles, { source: `${S.venue}.perp ${S.symbol}`, tf: S.tf });
  } catch (e) {
    chart.setData([], { source: 'candles failed: ' + e.message, tf: S.tf });
  }
}

async function loadEmptyDetail() {
  const box = $('empty-detail');
  if (!box) return;
  try {
    const h = await api('/v1/health');
    const runs = (h.runs || []).slice(0, 4);
    if (!runs.length) { box.textContent = 'No ingestion attempt has been recorded at all.'; return; }
    const when = new Date(runs[0].ts).toISOString().replace('T', ' ').slice(0, 19) + 'Z';
    const fails = runs.filter((r) => !r.ok).map((r) => `${r.venue}: ${r.err || 'failed'}`);
    box.innerHTML = `Last ingestion attempt ${when}.` +
      (fails.length ? `<br><span style="color:var(--amber)">${esc(fails.join(' · '))}</span>` : '') +
      (S.err ? `<br><span style="color:var(--down)">${esc(S.err)}</span>` : '');
  } catch (e) {
    box.innerHTML = `Could not read ingestion health either: <span style="color:var(--down)">${esc(e.message)}</span>`;
  }
}

function renderLAG(el) {
  const rows = (S.board && S.board.rows) || [];
  const flat = [];
  for (const r of rows) for (const p of r.provenance) {
    if (p.market !== 'perp') continue;
    flat.push({ symbol: r.symbol, venue: p.venue, dev: p.dev_bps, age: p.age_ms, quality: p.quality, px: p.price });
  }
  flat.sort((a, b) => Math.abs(b.dev || 0) - Math.abs(a.dev || 0));
  el.innerHTML = `<div class="panelhd">VENUE DEVIATION FROM THE COMPOSITE <span class="r">top 80 of ${flat.length} legs · a lag is not a trade until it survives fees</span></div>
    <table><thead><tr><th class="l">ASSET</th><th class="l">VENUE</th><th>PRICE</th><th>DEV bps</th><th>AGE</th><th>Q</th></tr></thead>
    <tbody>${flat.slice(0, 80).map((f) => `<tr data-sym="${f.symbol}">
      <td class="l sym">${f.symbol}</td><td class="l">${f.venue}</td>
      <td>${px(f.px)}</td>
      <td class="${Math.abs(f.dev || 0) > 10 ? 'amber' : ''}">${num(f.dev)}</td>
      <td class="dim">${age(f.age)}</td><td>${dot(f.quality)}</td></tr>`).join('')}</tbody></table>`;
  el.querySelectorAll('tr[data-sym]').forEach((tr) => tr.onclick = () => go('DES', tr.dataset.sym));
}

function renderOUT(el) {
  el.innerHTML = `
    <div class="cards">
      <div class="card"><h4>WHAT THIS PANEL WILL DO</h4>
        <div>When the current condition last occurred, what happened next over 1 hour, 1 day and 1 week: the share that went the same way, the average move, the sample size, and the uncertainty around it.</div>
      </div>
      <div class="card"><h4>WHY IT IS EMPTY</h4>
        <div>It needs stored history of both the condition and the outcome. The store started recording today, so the honest sample size right now is zero.</div>
        <div class="dim" style="margin-top:6px">It fills as data accumulates. Nothing is estimated or back-filled with a guess.</div>
      </div>
      <div class="card"><h4>CONDITIONS QUEUED</h4>
        <div class="kv" style="border:0;padding:0">
          <div class="k">Basis extreme</div><div class="v">|basis| &gt; 25 bps</div>
          <div class="k">Dispersion</div><div class="v">&gt; 15 bps</div>
          <div class="k">Venue lag</div><div class="v">|dev| &gt; 12 bps</div>
          <div class="k">Funding extreme</div><div class="v">z &gt; 2 over 90 events</div>
        </div>
      </div>
      <div class="card"><h4>STATUS</h4><div class="big amber">COLLECTING</div>
        <div class="dim" style="margin-top:6px">No hit rate will be shown until each condition has at least 30 independent occurrences. Below that the number is noise with a decimal point.</div>
      </div>
    </div>`;
}

async function renderSYS(el) {
  el.innerHTML = '<div class="empty">reading health…</div>';
  try {
    const h = await api('/v1/health');
    const ing = (h.layers && h.layers.ingestion) || [];
    const col = h.collector || {};
    const mins = (ms) => (Number.isFinite(ms) ? (ms < 60000 ? Math.round(ms / 1000) + 's' : (ms / 60000).toFixed(1) + 'm') : 'never');
    const card = (title, big, bigClass, rows) => `<div class="card"><h4>${title}</h4>
      <div class="big ${bigClass}">${big}</div>
      <div class="kv">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div></div>`;

    // OK only if the collector actually ran recently. Silence is not health.
    const collectorState = (col.last_error && (col.last_attempt_age_ms === null || col.last_attempt_age_ms < 660000))
      ? ['FAILED', 'down']
      : (col.last_attempt_age_ms === null ? ['NEVER RAN', 'down']
        : (col.last_attempt_age_ms > 660000 ? ['STOPPED', 'down'] : ['OK', 'teal']));

    el.innerHTML = `<div class="cards">
      ${card('COLLECTOR', collectorState[0], collectorState[1], [
        ['last attempt', h.collector && h.collector.last_attempt_ts ? new Date(h.collector.last_attempt_ts).toISOString().slice(11, 19) + 'Z · ' + mins(h.collector.last_attempt_age_ms) + ' ago' : 'never'],
        ['last success', h.collector && h.collector.last_success_ts ? new Date(h.collector.last_success_ts).toISOString().slice(11, 19) + 'Z' : 'never'],
        ['last error', h.collector && h.collector.last_error ? '<span class="down">' + esc(h.collector.last_error) + '</span>' : (collectorState[0] === 'OK' ? 'none' : '<span class="down">no error recorded — the run never reached the database</span>')]
      ])}
      ${card('BOARD', S.board ? String((S.board.rows || []).length) : '—', (S.board && (S.board.rows || []).length) ? 'teal' : 'down', [
        ['assets served', S.board ? String((S.board.rows || []).length) : '0'],
        ['newest data', (S.board && (S.board.rows || []).length)
          ? mins(Math.min(...S.board.rows.map((r) => (Number.isFinite(r.stalest_ms) ? r.stalest_ms : Infinity)))) + ' old'
          : 'no rows stored'],
        ['answered at', S.board && (S.board.generated_at || S.board.as_of) ? new Date(S.board.generated_at || S.board.as_of).toISOString().slice(11, 19) + 'Z' : '—']
      ])}
      ${card('STORAGE', (h.layers && h.layers.storage && h.layers.storage.quotes != null) ? String(h.layers.storage.quotes) + ' legs' : '—', '', [
        ['quote rows', String((h.layers.storage || {}).quotes ?? '—')],
        ['history rows', String((h.layers.storage || {}).quote_hist ?? '—')],
        ['alerts', String((h.layers.storage || {}).alerts ?? '—')]
      ])}
      ${ing.map((i) => card(i.venue.toUpperCase(), i.ok ? 'OK' : 'FAILED', i.ok ? 'teal' : 'down', [
        ['rows this tick', String(i.rows ?? '—')],
        ['fetch ms', String(i.ms ?? '—')],
        ['last success', Number.isFinite(i.last_ok_age_ms) ? mins(i.last_ok_age_ms) + ' ago' : 'never'],
        ['last attempt', mins(i.attempt_age_ms) + ' ago'],
      ])).replace('</div></div>', (i.err ? `<div class="err">${esc(i.err)}</div>` : '') + '</div>')}
    </div>`;
  } catch (e) {
    el.innerHTML = `<div class="empty">health failed: ${esc(e.message)}<br><span class="dim">this screen cannot report health it could not read</span></div>`;
  }
}

async function renderDOC(el) {
  el.innerHTML = '<div class="empty">reading coverage…</div>';
  try {
    const c = await api('/v1/coverage');
    const txt = [c.note, '', ...c.sources.map((s) => `${s.id.toUpperCase()}  [${s.markets.join(', ')}]  ${s.ccy}\n  gives: ${s.gives.join(', ')}\n  cannot: ${s.limits.join('; ')}`), '', 'RULES THE ENGINE KEEPS', ...c.rules.map((r, i) => `  ${i + 1}. ${r}`)].join('\n');
    el.innerHTML = `<pre class="doc">${esc(txt)}</pre>`;
  } catch (e) {
    el.innerHTML = `<div class="empty">coverage failed: ${esc(e.message)}</div>`;
  }
}

// ---------------- routing + command line ----------------
function go(screen, symbol) {
  S.screen = screen;
  if (symbol) S.symbol = symbol;
  location.hash = screen + (screen === 'DES' ? ':' + S.symbol : '');
  if (screen === 'DES') loadSym();
  render();
}

function fromHash() {
  const h = (location.hash || '').replace('#', '');
  const [sc, sym] = h.split(':');
  if (SCREENS[sc]) S.screen = sc;
  if (sym) S.symbol = sym.toUpperCase();
}

const CMDS = { MKT: 'MKT', MARKETS: 'MKT', DES: 'DES', CONTRACT: 'DES', LAG: 'LAG', OUT: 'OUT', SYS: 'SYS', DOC: 'DOC' };

function runCmd(raw) {
  const parts = raw.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return;
  if (parts.length === 2) {
    const [a, b] = parts;
    if (CMDS[a]) { go(CMDS[a], b); return; }
    if (CMDS[b]) { go(CMDS[b], a); return; }
  }
  if (CMDS[parts[0]]) return go(CMDS[parts[0]]);
  // a bare ticker goes to its contract page
  if (/^[A-Z0-9]{2,12}$/.test(parts[0])) return go('DES', parts[0]);
}

$('cmd').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { runCmd(e.target.value); e.target.value = ''; }
  if (e.key === 'Tab') {
    e.preventDefault();
    const v = e.target.value.toUpperCase();
    const hit = Object.keys(CMDS).find((k) => k.startsWith(v) && v);
    if (hit) e.target.value = hit;
  }
});
document.addEventListener('keydown', (e) => {
  const f = { F1: 'MKT', F2: 'DES', F3: 'LAG', F4: 'OUT', F5: 'SYS', F6: 'DOC' }[e.key];
  if (f) { e.preventDefault(); go(f); }
  if (e.key === '/' && document.activeElement !== $('cmd')) { e.preventDefault(); $('cmd').focus(); }
});

// ---------------- polling ----------------
// The pill is a claim about data, not about HTTP. It reads the age of the last real
// ingestion and says "no data" when there is none, with the attempt time and the error.
function setConn() {
  const el = $('conn');
  if (!el) return;
  if (S.err) { el.textContent = 'offline'; el.className = 'pill bad'; return; }
  const rows = (S.board && S.board.rows) || [];
  if (!rows.length) { el.textContent = 'no data'; el.className = 'pill bad'; return; }
  const freshest = Math.min(...rows.map((r) => (Number.isFinite(r.stalest_ms) ? r.stalest_ms : Infinity)));
  const mins = freshest / 60000;
  if (!Number.isFinite(mins)) { el.textContent = 'no data'; el.className = 'pill bad'; return; }
  if (mins > 15) { el.textContent = 'stale ' + mins.toFixed(0) + 'm'; el.className = 'pill warn'; return; }
  el.textContent = 'live ' + (mins < 1 ? '<1m' : Math.round(mins) + 'm');
  el.className = 'pill ok';
}

async function loadBoard() {
  try {
    const d = await api('/v1/board?limit=120&min_vol=200000');
    S.board = d; S.boardAt = Date.now(); S.err = null;
    setConn();
    if (S.screen === 'MKT' || S.screen === 'LAG') render();
    if (!((d.rows || []).length)) render();
  } catch (e) {
    S.err = 'board failed: ' + e.message;
    setConn();
    render();
  }
}
async function loadSym() {
  try {
    const d = await api('/v1/sym?symbol=' + encodeURIComponent(S.symbol));
    S.sym = d; S.symAt = Date.now();
    if (S.screen === 'DES') render();
  } catch (e) { S.err = 'contract failed: ' + e.message; render(); }
}

function tickClock() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
  $('clock-utc').textContent = now.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour12: false }) + ' UTC';
}

function renderNav() {
  const nav = $('nav');
  if (!nav) return;
  nav.innerHTML = Object.entries(SCREENS).map(([k, v]) =>
    `<button data-screen="${k}" class="${S.screen === k ? 'on' : ''}">${v.title}</button>`).join('');
  nav.querySelectorAll('button').forEach((b) => b.onclick = () => go(b.dataset.screen));
}

// Boot screen: shows on every load, never holds a returning user past ~1.3s.
(function boot() {
  const el = $('boot');
  if (!el) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = Date.now();
  const close = () => {
    const wait = reduce ? 0 : Math.max(0, 700 - (Date.now() - t0));
    setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 340); }, wait);
  };
  setTimeout(close, reduce ? 150 : 1300);
})();

fromHash();
tickClock();
setInterval(tickClock, 1000);
render();
loadBoard();
if (S.screen === 'DES') loadSym();
setInterval(loadBoard, 20000);
setInterval(() => { if (S.screen === 'DES') loadSym(); }, 15000);
setInterval(() => { if (S.screen === 'DES') loadChart(); }, 45000);
