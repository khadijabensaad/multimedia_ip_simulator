// Scène réseau 3D isométrique (canvas 2D, sans dépendance).
// Sources voix / vidéo / data → switch → routeur (files d'attente en tours) → lien WAN → serveur.
// Les paquets sont des cubes colorés ; un paquet rejeté devient rouge et tombe du routeur.
// Glisser pour tourner la scène, double-clic pour revenir à la vue initiale.

import { CLASSES, CLS } from "./ui.js";

const THETA0 = -0.5;
const MAX_PACKETS = 320;
const NODES = {
  voice: { x: -7.2, y: -3.1, w: 1.7, d: 1.7, h: 0.8 },
  video: { x: -7.2, y: 0, w: 1.7, d: 1.7, h: 0.8 },
  data: { x: -7.2, y: 3.1, w: 1.7, d: 1.7, h: 0.8 },
  switch: { x: -3.6, y: 0, w: 1.3, d: 2.4, h: 0.45 },
  router: { x: 0.4, y: 0, w: 2.3, d: 2.3, h: 1.0 },
  wan: { x: 4.5, y: 0, r: 1.05, h: 0.45 },
  server: { x: 8.1, y: 0, w: 1.7, d: 2.1, h: 1.6 },
};
const LABEL = { voice: "Voix", video: "Vidéo", data: "Data", switch: "Switch", router: "Routeur", wan: "Lien WAN", server: "Serveur" };

// ------------------------------------------------------------------ couleurs
function rgb(c) {
  c = c.trim();
  if (c.startsWith("#")) {
    const h = c.length === 4 ? c.slice(1).split("").map((x) => x + x).join("") : c.slice(1, 7);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const m = c.match(/[\d.]+/g);
  return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const shade = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));

export class NetScene {
  constructor(canvas, { onHover = null } = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext("2d");
    this.onHover = onHover;
    this.theta = THETA0;
    this.vel = 0;
    this.packets = [];
    this.active = { voice: true, video: true, data: true };
    this.queue = { voice: 0, video: 0, data: 0 };
    this.qlim = { voice: 1, video: 1, data: 1 };
    this.util = null;
    this.qosOn = false;
    this.prev = null;
    this.hoverId = null;
    this.raf = null;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.readTheme();
    this.resize();
    this.ro = new ResizeObserver(() => { this.resize(); this.invalidate(); });
    this.ro.observe(canvas);
    this.onTheme = () => { this.readTheme(); this.invalidate(); };
    addEventListener("themechange", this.onTheme);
    this.bindPointer();
    this.invalidate();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    removeEventListener("themechange", this.onTheme);
    this.dead = true;
  }

  readTheme() {
    const s = getComputedStyle(document.documentElement);
    const v = (n) => rgb(s.getPropertyValue(n) || "#888");
    this.col = {
      surface: v("--surface"), surface2: v("--surface-2"), line: v("--line"), line2: v("--line-2"), ink: v("--ink"), muted: v("--muted"),
      floor: v("--scene-floor"), floorLine: v("--scene-floor-line"), ok: v("--ok"), warn: v("--warn"), crit: v("--crit"),
      dark: document.documentElement.dataset.theme === "dark",
    };
    for (const c of CLASSES) this.col[c] = rgb(CLS[c].color);
  }

  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.W = Math.max(300, r.width); this.H = Math.max(240, r.height);
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.k = Math.min(this.W / 20.5, this.H / 10.4);
    this.cx = this.W / 2 + this.k * 0.2;
    this.cy = this.H * 0.6;
  }

  P(x, y, z = 0) {
    const c = Math.cos(this.theta), s = Math.sin(this.theta);
    const rx = x * c - y * s, ry = x * s + y * c;
    return [this.cx + rx * this.k, this.cy + ry * this.k * 0.52 - z * this.k * 0.92, ry];
  }

  // ------------------------------------------------------------------ données
  setConfig(cfg) {
    for (const c of CLASSES) this.active[c] = cfg.flows.some((f) => f.type === c && f.enabled !== false);
    this.qosOn = !!cfg.qos?.enabled;
    this.invalidate();
  }

  clearPackets() {
    this.packets = [];
    this.prev = null;
    this.util = null;
    this.queue = { voice: 0, video: 0, data: 0 };
    this.invalidate();
  }

  update(state, win) {
    if (!state) return;
    const lim = state.queue_limits || {};
    for (const c of CLASSES) {
      this.queue[c] = state.queue?.[c] || 0;
      this.qlim[c] = lim[c] || lim.total || 100;
    }
    this.qosOn = state.scheduler !== "fifo";
    this.util = win ? win.utilization : this.util;
    const lat = win?.classes?.all?.latency ?? 20;
    // deltas par classe depuis le dernier instantané
    const agg = { voice: [0, 0], video: [0, 0], data: [0, 0] };
    for (const f of state.flows || []) if (agg[f.type]) { agg[f.type][0] += f.sent || 0; agg[f.type][1] += f.drops || 0; }
    const dr = state.drops || { buffer: 0, link: 0, policer: 0 };
    if (this.prev) {
      const dBuf = dr.buffer + dr.policer - this.prev.drops.buffer - this.prev.drops.policer, dLink = dr.link - this.prev.drops.link;
      const linkShare = dBuf + dLink > 0 ? dLink / (dBuf + dLink) : 0;
      const deltas = CLASSES.map((c) => [c, Math.max(0, agg[c][0] - this.prev.agg[c][0]), Math.max(0, agg[c][1] - this.prev.agg[c][1])]);
      const total = deltas.reduce((a, d) => a + d[1], 0);
      const room = Math.max(0, MAX_PACKETS - this.packets.length);
      const scale = Math.max(1, total / Math.min(30, room || 1));
      const now = performance.now(), dur = (1900 + Math.min(1800, lat * 9)) * (this.reduced ? 1.4 : 1);
      for (const [c, s, d] of deltas) {
        let n = Math.round(s / scale);
        if (s > 0 && !n && Math.random() < s / scale) n = 1;
        let nd = d > 0 ? Math.max(1, Math.round(d / scale)) : 0;
        nd = Math.min(nd, Math.max(n, 1));
        for (let i = 0; i < Math.max(n, nd); i++) {
          const drop = i < nd ? (Math.random() < linkShare ? "link" : "router") : null;
          this.packets.push({ c, t0: now + Math.random() * 200, dur: dur * (0.92 + Math.random() * 0.16), drop, side: Math.random() < 0.5 ? -1 : 1, lane: (Math.random() - 0.5) * 0.5 });
        }
      }
    }
    this.prev = { agg, drops: { ...dr } };
    this.invalidate();
  }

  // ------------------------------------------------------------------ interactions
  bindPointer() {
    const cv = this.cv;
    let dragging = false, lastX = 0, lastT = 0;
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return; // le toucher fait défiler la page
      dragging = true; lastX = e.clientX; lastT = performance.now(); this.vel = 0;
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (dragging) {
        const dx = e.clientX - lastX, now = performance.now();
        this.theta += dx * 0.0075;
        this.vel = (dx * 0.0075) / Math.max(1, now - lastT) * 16;
        lastX = e.clientX; lastT = now;
        this.invalidate();
        return;
      }
      const r = cv.getBoundingClientRect();
      this.hover(e.clientX - r.left, e.clientY - r.top);
    });
    const end = () => { dragging = false; if (this.reduced) this.vel = 0; this.invalidate(); };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("pointerleave", () => { if (this.hoverId) { this.hoverId = null; this.onHover?.(null); this.invalidate(); } });
    cv.addEventListener("dblclick", () => { this.target = THETA0; this.vel = 0; this.invalidate(); });
  }

  hover(mx, my) {
    let best = null, bd = Infinity;
    for (const [id, n] of Object.entries(NODES)) {
      if (CLASSES.includes(id) && !this.active[id]) continue;
      const [X, Y] = this.P(n.x, n.y, n.h * 0.6);
      const d = Math.hypot(mx - X, my - Y);
      if (d < this.k * 1.3 && d < bd) { bd = d; best = { id, x: X, y: this.P(n.x, n.y, n.h + 0.4)[1] }; }
    }
    const id = best?.id || null;
    if (id !== this.hoverId) { this.hoverId = id; this.invalidate(); }
    this.onHover?.(best);
  }

  // ------------------------------------------------------------------ rendu
  invalidate() {
    if (!this.raf && !this.dead) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  frame(now) {
    this.raf = null;
    if (this.dead) return;
    let again = false;
    if (this.target != null) {
      const d = this.target - this.theta;
      this.theta += d * 0.18;
      if (Math.abs(d) < 0.002) { this.theta = this.target; this.target = null; } else again = true;
    } else if (Math.abs(this.vel) > 0.0004) {
      this.theta += this.vel; this.vel *= 0.92; again = true;
    }
    this.draw(now);
    if (this.packets.length) again = true;
    if (again) this.invalidate();
  }

  poly(pts, fill, stroke, lw = 1) {
    const g = this.ctx;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  // boîte : base (x,y,z0), emprise w×d, hauteur h ; top = couleur du dessus, body = couleur des flancs
  box(x, y, z0, w, d, h, top, body, edge = true, alpha = 1) {
    const cs = [[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]];
    const B = cs.map(([a, b]) => this.P(a, b, z0)), T = cs.map(([a, b]) => this.P(a, b, z0 + h));
    const faces = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      faces.push({ pts: [B[i], B[j], T[j], T[i]], depth: (B[i][2] + B[j][2]) / 2, i });
    }
    faces.sort((a, b) => a.depth - b.depth);
    const stroke = edge ? css(this.col.line2, 0.9 * alpha) : null;
    for (const f of faces.slice(2)) {
      const lit = f.i % 2 === 0 ? 0.86 : 0.74;
      this.poly(f.pts, css(shade(body, this.col.dark ? lit + 0.1 : lit + 0.12), alpha), stroke, 1);
    }
    this.poly(T, css(top, alpha), stroke, 1);
  }

  prism(x, y, z0, r, h, top, body) {
    const n = 18, B = [], T = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      B.push(this.P(x + Math.cos(a) * r, y + Math.sin(a) * r, z0));
      T.push(this.P(x + Math.cos(a) * r, y + Math.sin(a) * r, z0 + h));
    }
    const faces = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push({ pts: [B[i], B[j], T[j], T[i]], depth: (B[i][2] + B[j][2]) / 2 }); }
    faces.sort((a, b) => a.depth - b.depth);
    for (const f of faces.slice(n / 2)) this.poly(f.pts, css(shade(body, this.col.dark ? 0.9 : 0.86)), null);
    this.poly(T, css(top), css(this.col.line2), 1);
  }

  path(c) {
    const s = NODES[c], sw = NODES.switch, r = NODES.router, w = NODES.wan, sv = NODES.server;
    return [[s.x + s.w / 2, s.y], [sw.x - sw.w / 2, sw.y + s.y * 0.25], [sw.x + sw.w / 2, 0], [r.x, 0], [w.x, 0], [sv.x - sv.w / 2, 0]];
  }

  pointAt(pts, t) {
    let L = 0;
    const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
    let d = t * L;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) { const u = Math.min(1, d / seg[i]); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u]; }
      d -= seg[i];
    }
    return pts.at(-1);
  }

  fracOf(pts, idx) {
    let L = 0, upto = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L += l; if (i <= idx) upto += l; }
    return upto / L;
  }

  draw(now) {
    const g = this.ctx, C = this.col;
    g.clearRect(0, 0, this.W, this.H);

    // sol + grille
    const fl = [[-10, -5.4], [10.3, -5.4], [10.3, 5.4], [-10, 5.4]].map(([x, y]) => this.P(x, y, 0));
    this.poly(fl, css(C.floor), null);
    g.lineWidth = 1;
    g.strokeStyle = css(C.floorLine);
    g.beginPath();
    for (let x = -10; x <= 10.3; x += 1.15) { const a = this.P(x, -5.4), b = this.P(x, 5.4); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    for (let y = -5.4; y <= 5.4; y += 1.08) { const a = this.P(-10, y), b = this.P(10.3, y); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    g.stroke();

    // câbles
    const cable = (pts, color, w) => {
      g.beginPath();
      pts.forEach(([x, y], i) => { const p = this.P(x, y, 0.06); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
      g.strokeStyle = color; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.stroke();
    };
    for (const c of CLASSES) cable(this.path(c).slice(0, 3), css(this.active[c] ? mix(C.line2, C[c], 0.35) : C.line2, this.active[c] ? 1 : 0.5), 3);
    cable([[NODES.switch.x + 0.6, 0], [NODES.router.x - 1.1, 0]], css(C.line2), 4);
    const u = this.util, uc = u == null ? C.line2 : u < 0.7 ? C.ok : u < 0.9 ? C.warn : C.crit;
    cable([[NODES.router.x + 1.1, 0], [NODES.wan.x - 1, 0]], css(C.line2, 0.6), 14);
    cable([[NODES.router.x + 1.1, 0], [NODES.wan.x - 1, 0]], css(uc), 4 + (u ?? 0) * 6);
    cable([[NODES.wan.x + 1, 0], [NODES.server.x - 0.85, 0]], css(C.line2), 4);

    // objets triés en profondeur (équipements + paquets)
    const items = [];
    for (const id of Object.keys(NODES)) items.push({ kind: "node", id, depth: this.P(NODES[id].x, NODES[id].y)[2] });
    const rFrac = this.fracOf(this.path("voice"), 3), wFrac = this.fracOf(this.path("voice"), 4);
    const keep = [];
    for (const p of this.packets) {
      const t = (now - p.t0) / p.dur;
      if (t < 0) { keep.push(p); continue; }
      const stopAt = p.drop === "router" ? rFrac : p.drop === "link" ? wFrac : 1;
      if (t >= stopAt && p.drop) {
        const k = (t - stopAt) / 0.22;
        if (k >= 1) continue;
        const [x, y] = this.pointAt(this.path(p.c), stopAt);
        items.push({ kind: "pkt", x: x + 0.3 * k, y: y + p.side * (0.6 + k * 1.8), z: 0.3 + 1.2 * k - 2.6 * k * k, color: C.crit, a: 1 - k, depth: this.P(x, y + p.side)[2] });
        keep.push(p);
        continue;
      }
      if (t >= 1) continue;
      const [x, y] = this.pointAt(this.path(p.c), t);
      const nearRouter = Math.abs(t - rFrac) < 0.04;
      items.push({ kind: "pkt", x, y: y + p.lane * (nearRouter ? 0.2 : 0.6), z: nearRouter ? 1.05 : 0.18, color: C[p.c], a: t > 0.96 ? (1 - t) / 0.04 : 1, depth: this.P(x, y)[2] });
      keep.push(p);
    }
    this.packets = keep;
    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) (it.kind === "node" ? this.drawNode(it.id) : this.box(it.x, it.y, it.z, 0.3, 0.3, 0.3, mix(it.color, [255, 255, 255], 0.25), it.color, false, Math.max(0, it.a)));

    // étiquettes
    g.textAlign = "center";
    for (const [id, n] of Object.entries(NODES)) {
      const on = !CLASSES.includes(id) || this.active[id];
      const extra = id === "router" ? 2.9 : 0.55;
      const [X, Y] = this.P(n.x, n.y, (n.h || 0.5) + extra);
      g.font = `${this.hoverId === id ? 700 : 600} ${Math.max(11, Math.min(14, this.k * 0.42))}px ${getComputedStyle(document.body).fontFamily}`;
      g.fillStyle = css(on ? C.ink : C.muted, on ? 1 : 0.6);
      g.fillText(id === "router" ? (this.qosOn ? "Routeur · QoS" : "Routeur") : LABEL[id], X, Y);
    }
  }

  drawNode(id) {
    const n = NODES[id], C = this.col, hov = this.hoverId === id;
    const body = hov ? mix(C.surface, C.ink, 0.06) : C.surface;
    if (CLASSES.includes(id)) {
      const on = this.active[id];
      this.box(n.x, n.y, 0, n.w, n.d, n.h, on ? mix(C.surface, C[id], C.dark ? 0.45 : 0.28) : C.surface2, body, true, on ? 1 : 0.55);
      if (on) this.box(n.x, n.y, n.h, n.w * 0.5, n.d * 0.5, 0.06, C[id], C[id], false);
      return;
    }
    if (id === "wan") return this.prism(n.x, n.y, 0, n.r, n.h, mix(C.surface, C.ink, 0.04), body);
    if (id === "router") {
      this.box(n.x, n.y, 0, n.w, n.d, n.h, mix(C.surface, C.ink, C.dark ? 0.1 : 0.05), body);
      // files d'attente : une tour par classe, hauteur = remplissage
      const ys = [-0.65, 0, 0.65];
      CLASSES.forEach((c, i) => {
        const f = Math.min(1, this.queue[c] / Math.max(1, this.qlim[c]));
        this.box(n.x - 0.15, n.y + ys[i], n.h, 0.5, 0.5, 1.9, C.surface2, C.surface2, true, 0.35);
        if (f > 0.003) this.box(n.x - 0.15, n.y + ys[i], n.h, 0.5, 0.5, 0.05 + f * 1.85, mix(C[c], [255, 255, 255], 0.25), f > 0.85 ? C.crit : C[c], false);
      });
      return;
    }
    this.box(n.x, n.y, 0, n.w, n.d, n.h, mix(C.surface, C.ink, 0.04), body);
    if (id === "server") for (let i = 1; i <= 3; i++) this.box(n.x - n.w / 2 - 0.001, n.y, i * 0.38, 0.02, n.d * 0.7, 0.05, C.line2, C.line2, false);
  }
}
