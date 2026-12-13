// Graphiques SVG sans dépendance : courbes et barres groupées, compatibles thème clair/sombre.

import { esc, fmt } from "./ui.js";

function niceScale(min, max, n = 4) {
  if (!(max > min)) max = min + 1;
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw)), r = raw / mag;
  const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(8));
  return { lo, hi, ticks };
}
const short = (v) => (Math.abs(v) >= 1000 ? fmt(v / 1000, 1) + "k" : fmt(v, Number.isInteger(v) || Math.abs(v) >= 10 ? 0 : 1));

class Base {
  constructor(el, o) {
    this.el = el; this.o = o;
    el.classList.add("chart");
    el.innerHTML = "";
    this.svgBox = document.createElement("div");
    this.tip = document.createElement("div");
    this.tip.className = "chart-tip";
    el.append(this.svgBox, this.tip);
    this.w = el.clientWidth;
    this.ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - this.w) > 2) { this.w = el.clientWidth; this.render(); } });
    this.ro.observe(el);
  }
  destroy() { this.ro.disconnect(); }
  set(d) { this.d = d; this.render(); }
  tipAt(x, html) {
    this.tip.innerHTML = html;
    const w = this.tip.offsetWidth || 150, W = this.el.clientWidth;
    this.tip.style.left = `${Math.min(Math.max(x, w / 2), W - w / 2)}px`;
    this.tip.style.top = `${this.o.pad.t + 6}px`;
    this.tip.style.opacity = "1";
  }
  bindHover(fn) {
    const ov = this.svgBox.querySelector(".ov");
    if (!ov) return;
    ov.addEventListener("pointermove", (e) => fn(e.clientX - this.el.getBoundingClientRect().left));
    ov.addEventListener("pointerleave", () => { this.tip.style.opacity = "0"; const h = this.svgBox.querySelector(".hv"); if (h) h.innerHTML = ""; });
  }
}

export class LineChart extends Base {
  constructor(el, o = {}) {
    super(el, { height: 240, pad: { t: 26, r: 12, b: 26, l: 40 }, unit: "", yMin: 0, yMax: null, xMin: null, xMax: null, thresholds: [], digits: 1, xFmt: (v) => `${fmt(v, Number.isInteger(+v.toFixed(6)) ? 0 : 1)} s`, empty: "Les mesures apparaîtront ici.", ...o });
    this.d = { x: [], series: [] };
    this.render();
  }
  render() {
    const o = this.o, W = Math.max(240, this.el.clientWidth || 600), H = o.height, p = o.pad, iw = W - p.l - p.r, ih = H - p.t - p.b;
    const { x = [], series = [] } = this.d;
    let mx = 0, has = false;
    for (const s of series) for (const v of s.values) if (v != null) { has = true; mx = Math.max(mx, v); }
    for (const t of o.thresholds) if (t.y < mx * 1.8) mx = Math.max(mx, t.y * 1.1);
    const sc = niceScale(o.yMin, o.yMax ?? Math.max(mx * 1.1, o.yMin + 1));
    const yMax = o.yMax ?? sc.hi, yMin = o.yMin;
    const x0 = o.xMin ?? x[0] ?? 0, x1 = o.xMax ?? (x.length > 1 ? x.at(-1) : x0 + 1);
    const sx = (v) => p.l + ((v - x0) / (x1 - x0 || 1)) * iw, sy = (v) => p.t + (1 - (Math.min(v, yMax) - yMin) / (yMax - yMin || 1)) * ih;
    this.geo = { sx, sy, x0, x1, p, iw, ih };
    let g = "";
    for (const t of sc.ticks) if (t <= yMax + 1e-9) g += `<line class="g" x1="${p.l}" x2="${W - p.r}" y1="${sy(t)}" y2="${sy(t)}"/><text class="ax" x="${p.l - 8}" y="${sy(t) + 4}" text-anchor="end">${short(t)}</text>`;
    if (o.unit) g += `<text class="ax" x="${p.l - 8}" y="${p.t - 12}" text-anchor="end">${esc(o.unit)}</text>`;
    if (x.length > 1) for (const t of niceScale(x0, x1, Math.max(2, Math.floor(iw / 110))).ticks) if (t >= x0 && t <= x1) g += `<text class="ax" x="${sx(t)}" y="${H - 6}" text-anchor="middle">${esc(o.xFmt(t))}</text>`;
    let paths = "";
    for (const s of series) {
      let d = "", pen = false, area = "", seg = [];
      const flush = () => {
        if (s.area && seg.length > 1) area += `<path d="M${seg.map(([a, b]) => `${a},${b}`).join("L")}L${seg.at(-1)[0]},${sy(yMin)}L${seg[0][0]},${sy(yMin)}Z" style="fill:${s.color}" opacity=".1"/>`;
        seg = [];
      };
      s.values.forEach((v, i) => {
        if (v == null) { pen = false; flush(); return; }
        const X = sx(x[i]).toFixed(1), Y = sy(v).toFixed(1);
        d += `${pen ? "L" : "M"}${X},${Y}`; pen = true; seg.push([X, Y]);
      });
      flush();
      paths += area + `<path d="${d}" fill="none" style="stroke:${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
      if (s.dots) s.values.forEach((v, i) => { if (v != null) paths += `<circle cx="${sx(x[i])}" cy="${sy(v)}" r="3.5" style="fill:${s.color}"/>`; });
    }
    for (const t of o.thresholds) if (t.y <= yMax) paths += `<line class="thr" x1="${p.l}" x2="${W - p.r}" y1="${sy(t.y)}" y2="${sy(t.y)}" style="stroke:var(--warn)"/><text class="ax" x="${W - p.r}" y="${sy(t.y) - 5}" text-anchor="end" style="fill:var(--warn)">${esc(t.label)}</text>`;
    const empty = has ? "" : `<text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">${esc(o.empty)}</text>`;
    this.svgBox.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "graphique")}">${g}${paths}${empty}<g class="hv"></g><rect class="ov" x="${p.l}" y="${p.t}" width="${iw}" height="${ih}" fill="transparent"/></svg>`;
    this.bindHover((mx) => this.hover(mx));
  }
  hover(mx) {
    const { x = [], series = [] } = this.d;
    if (!x.length) return;
    const { sx, sy, x0, x1, p, iw, ih } = this.geo, xv = x0 + ((mx - p.l) / iw) * (x1 - x0);
    let i = 0, best = Infinity;
    x.forEach((v, k) => { const dd = Math.abs(v - xv); if (dd < best) { best = dd; i = k; } });
    const X = sx(x[i]);
    let h = `<line class="hl" x1="${X}" x2="${X}" y1="${p.t}" y2="${p.t + ih}"/>`, rows = "";
    for (const s of series) {
      const v = s.values[i];
      if (v != null) h += `<circle cx="${X}" cy="${sy(v)}" r="4" style="fill:${s.color};stroke:var(--surface)" stroke-width="2"/>`;
      rows += `<div class="t-row"><span style="color:${s.color}">${esc(s.name)}</span><b>${v == null ? "—" : fmt(v, this.o.digits)} ${esc(this.o.unit)}</b></div>`;
    }
    this.svgBox.querySelector(".hv").innerHTML = h;
    this.tipAt(X, `<div class="muted" style="margin-bottom:3px">${esc(this.o.xFmt(x[i]))}</div>${rows}`);
  }
}

export class BarChart extends Base {
  constructor(el, o = {}) {
    super(el, { height: 220, pad: { t: 22, r: 8, b: 28, l: 40 }, unit: "", digits: 1, ...o });
    this.d = { categories: [], series: [] };
    this.render();
  }
  render() {
    const o = this.o, W = Math.max(240, this.el.clientWidth || 500), H = o.height, p = o.pad, iw = W - p.l - p.r, ih = H - p.t - p.b;
    const { categories = [], series = [] } = this.d;
    let mx = 0;
    for (const s of series) for (const v of s.values) mx = Math.max(mx, v || 0);
    const sc = niceScale(0, Math.max(mx * 1.12, 1e-6)), sy = (v) => p.t + (1 - v / sc.hi) * ih;
    let g = "";
    for (const t of sc.ticks) g += `<line class="g" x1="${p.l}" x2="${W - p.r}" y1="${sy(t)}" y2="${sy(t)}"/><text class="ax" x="${p.l - 8}" y="${sy(t) + 4}" text-anchor="end">${short(t)}</text>`;
    if (o.unit) g += `<text class="ax" x="${p.l - 8}" y="${p.t - 8}" text-anchor="end">${esc(o.unit)}</text>`;
    const gw = iw / Math.max(1, categories.length), n = series.length, bw = Math.min(40, (gw * 0.66) / Math.max(1, n));
    let b = "";
    categories.forEach((c, ci) => {
      const gx = p.l + gw * ci + (gw - bw * n - (n - 1) * 4) / 2;
      series.forEach((s, si) => {
        const v = s.values[ci] ?? 0, x = gx + si * (bw + 4);
        b += `<rect x="${x}" y="${sy(v)}" width="${bw}" height="${Math.max(1, sy(0) - sy(v))}" rx="4" style="fill:${s.color}"><title>${esc(s.name)} · ${esc(c)} : ${fmt(v, o.digits)} ${esc(o.unit)}</title></rect>`;
        b += `<text class="ax" x="${x + bw / 2}" y="${sy(v) - 6}" text-anchor="middle" style="fill:var(--ink-2)">${fmt(v, o.digits)}</text>`;
      });
      g += `<text class="ax" x="${p.l + gw * ci + gw / 2}" y="${H - 6}" text-anchor="middle" style="fill:var(--ink-2);font-size:13px">${esc(c)}</text>`;
    });
    this.svgBox.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "graphique")}">${g}${b}</svg>`;
  }
}

// Mini-courbe pour les tuiles d'indicateurs (SVG en chaîne, sans axes).
export function spark(values, color, { w = 140, h = 34, max = null } = {}) {
  const v = values.map((x) => (x == null || Number.isNaN(x) ? null : x));
  const nums = v.filter((x) => x != null);
  if (nums.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${h - 2}" y2="${h - 2}" style="stroke:var(--line)" stroke-dasharray="3 4"/></svg>`;
  const hi = max ?? (Math.max(...nums) * 1.15 || 1), n = v.length;
  let d = "", pen = false, first = null, lastX = 0;
  v.forEach((x, i) => {
    if (x == null) { pen = false; return; }
    const X = (i / (n - 1)) * w, Y = h - 2 - (Math.min(x, hi) / hi) * (h - 4);
    d += `${pen ? "L" : "M"}${X.toFixed(1)},${Y.toFixed(1)}`; pen = true;
    if (first == null) first = X; lastX = X;
  });
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d}L${lastX.toFixed(1)},${h}L${first.toFixed(1)},${h}Z" style="fill:${color}" opacity=".12"/>
    <path d="${d}" fill="none" style="stroke:${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
