// Own canvas chart engine. No third-party charting library, by decision.
// Draws candles, volume, VWAP, axes, and a crosshair readout. Everything it draws
// comes from the candle array it was given; it computes nothing about price levels
// beyond what is on screen.
(function () {
  const CSS = getComputedStyle(document.documentElement);
  const c = (n, f) => (CSS.getPropertyValue(n) || f).trim();

  class Chart {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.data = [];
      this.hover = null;
      this.opts = { source: '', tf: '' };
      this._bind();
    }
    _bind() {
      const move = (e) => {
        const r = this.cv.getBoundingClientRect();
        this.hover = { x: e.clientX - r.left, y: e.clientY - r.top };
        this.draw();
      };
      this.cv.addEventListener('mousemove', move);
      this.cv.addEventListener('mouseleave', () => { this.hover = null; this.draw(); });
      this.cv.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) move(t); }, { passive: true });
      window.addEventListener('resize', () => this.draw());
    }
    setData(candles, opts) {
      this.data = (candles || []).filter((d) => Number.isFinite(d.c));
      this.opts = opts || this.opts;
      this.draw();
    }
    draw() {
      const cv = this.cv, dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || 600, h = cv.clientHeight || 320;
      if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      const g = this.ctx;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = c('--bg', '#06080b'); g.fillRect(0, 0, w, h);

      const padR = 62, padB = 26, padT = 8, volH = Math.max(36, h * 0.18);
      const plotW = w - padR, plotH = h - padB - padT - volH;
      const d = this.data;
      if (!d.length) {
        g.fillStyle = c('--dim', '#6f7d8c'); g.font = '11px ui-monospace, monospace';
        g.fillText('no bars', 12, 24);
        return;
      }
      const hi = Math.max(...d.map((x) => x.h)), lo = Math.min(...d.map((x) => x.l));
      const pad = (hi - lo) * 0.08 || hi * 0.001;
      const top = hi + pad, bot = lo - pad;
      const y = (p) => padT + (top - p) / (top - bot) * plotH;
      const bw = plotW / d.length;
      const x = (i) => i * bw;

      // grid + price axis
      g.strokeStyle = c('--line', '#1b222c'); g.lineWidth = 1;
      g.fillStyle = c('--dim', '#6f7d8c'); g.font = '10px ui-monospace, monospace';
      for (let i = 0; i <= 4; i++) {
        const p = bot + (top - bot) * (i / 4), yy = Math.round(y(p)) + 0.5;
        g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
        g.fillText(fmt(p), plotW + 6, yy + 3);
      }
      // volume
      const vmax = Math.max(...d.map((q) => q.v || 0)) || 1;
      for (let i = 0; i < d.length; i++) {
        const q = d[i];
        g.fillStyle = q.c >= q.o ? 'rgba(58,167,109,.34)' : 'rgba(200,84,80,.34)';
        const vh = (q.v || 0) / vmax * (volH - 4);
        g.fillRect(x(i) + bw * 0.18, h - padB - vh, Math.max(1, bw * 0.64), vh);
      }
      // candles
      for (let i = 0; i < d.length; i++) {
        const q = d[i], up = q.c >= q.o;
        const col = up ? c('--up', '#3aa76d') : c('--down', '#c85450');
        g.strokeStyle = col; g.fillStyle = col;
        const cx = x(i) + bw / 2;
        g.beginPath(); g.moveTo(cx, y(q.h)); g.lineTo(cx, y(q.l)); g.stroke();
        const yo = y(q.o), yc = y(q.c);
        const bh = Math.max(1, Math.abs(yc - yo));
        g.fillRect(x(i) + bw * 0.18, Math.min(yo, yc), Math.max(1, bw * 0.64), bh);
      }
      // VWAP from the bars on screen (derived, labelled as such in the chart meta)
      let pv = 0, vv = 0;
      g.beginPath(); g.strokeStyle = c('--violet', '#9b8cff'); g.lineWidth = 1.2;
      for (let i = 0; i < d.length; i++) {
        const q = d[i], tp = (q.h + q.l + q.c) / 3, v = q.v || 0;
        pv += tp * v; vv += v;
        const vw = vv ? pv / vv : q.c;
        const yy = y(vw);
        i ? g.lineTo(x(i) + bw / 2, yy) : g.moveTo(x(i) + bw / 2, yy);
      }
      g.stroke();
      // time axis
      g.fillStyle = c('--dim2', '#4a5563');
      const step = Math.ceil(d.length / 6);
      for (let i = 0; i < d.length; i += step) {
        const t = new Date(d[i].t);
        const label = this.opts.tf === '1d' ? t.toISOString().slice(5, 10) : t.toISOString().slice(11, 16);
        g.fillText(label, x(i) + 2, h - 6);
      }
      // crosshair
      if (this.hover && this.hover.x < plotW && this.hover.y < h - padB) {
        const i = Math.max(0, Math.min(d.length - 1, Math.floor(this.hover.x / bw)));
        const q = d[i];
        g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x(i) + bw / 2, padT); g.lineTo(x(i) + bw / 2, h - padB); g.stroke();
        g.beginPath(); g.moveTo(0, this.hover.y); g.lineTo(plotW, this.hover.y); g.stroke();
        const lines = [
          new Date(q.t).toISOString().replace('T', ' ').slice(0, 16) + 'Z',
          'O ' + fmt(q.o) + '  H ' + fmt(q.h),
          'L ' + fmt(q.l) + '  C ' + fmt(q.c),
          'V ' + fmt(q.v)
        ];
        const bx = 8, by = padT + 6, bwid = 150, bhei = 14 * lines.length + 8;
        g.fillStyle = 'rgba(8,11,15,.92)'; g.strokeStyle = c('--line2', '#26303d');
        g.fillRect(bx, by, bwid, bhei); g.strokeRect(bx, by, bwid, bhei);
        g.fillStyle = c('--text', '#d7dee7'); g.font = '10px ui-monospace, monospace';
        lines.forEach((ln, k) => g.fillText(ln, bx + 7, by + 15 + k * 14));
      }
      // meta, top-left so it never collides with the time axis
      g.fillStyle = c('--dim2', '#4a5563'); g.font = '10px ui-monospace, monospace';
      g.fillText((this.opts.source || '') + '  ' + (this.opts.tf || '') + '  bars ' + d.length, 8, 12);
    }
  }
  function fmt(n) {
    if (!Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1000) return n.toFixed(1);
    if (a >= 10) return n.toFixed(2);
    if (a >= 1) return n.toFixed(3);
    return n.toFixed(5);
  }
  window.Chart = Chart;
})();
