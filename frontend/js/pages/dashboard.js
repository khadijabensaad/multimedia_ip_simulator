// Interface 1 — Dashboard : santé du réseau, réseau 3D miniature, indicateurs clés, courbes, alertes.

import { store, on, liveStart } from "../store.js";
import { CLASSES, CLS, WORD, auto, clock, esc, fmt, healthState, icon, ring, status, why, worst } from "../ui.js";
import { aggregate, healthScore } from "../metrics.js";
import { offered } from "../model.js";
import { NetScene } from "../scene3d.js";
import { LineChart, spark } from "../charts.js";

const SEV = { critical: "crit", warn: "warn", success: "ok", info: "idle" };

export default function dashboard(view) {
  let metric = "latency";
  const offs = [];

  view.innerHTML = `
    <div class="stack">
      <section class="hero panel">
        <div class="hero-info" id="hero"></div>
        <div class="hero-scene">
          <canvas class="scene" id="mini" aria-label="Réseau simulé en 3D"></canvas>
          <a class="hero-link" href="#/topology">Ouvrir la topologie ${icon("arrow")}</a>
        </div>
      </section>
      <section class="kpis" id="kpis"></section>
      <section class="dash-grid">
        <div class="panel pad">
          <div class="chart-head">
            <div class="seg" id="mseg">${[["latency", "Latence"], ["jitter", "Jitter"], ["throughput", "Débit"], ["loss", "Pertes"]].map(([k, l]) =>
              `<button type="button" data-m="${k}" class="${k === metric ? "on" : ""}">${l}</button>`).join("")}</div>
            <div class="legend">${CLASSES.map((c) => `<span class="c-${c}"><i></i>${CLS[c].label}</span>`).join("")}</div>
          </div>
          <div id="chart"></div>
        </div>
        <div class="stack">
          <div class="panel pad"><div class="sec-head"><h3>Répartition du débit</h3><span class="muted small" id="cap"></span></div><div id="split"></div></div>
          <div class="panel pad"><div class="sec-head"><h3>Alertes</h3><span class="muted small" id="al-n"></span></div><div class="alerts" id="alerts"></div></div>
        </div>
      </section>
    </div>`;
  const $ = (s) => view.querySelector(s);

  const scene = new NetScene($("#mini"));
  scene.setConfig(store.config);

  // ---------------------------------------------------------------- héros : verdict
  function renderHero() {
    const L = store.live, th = store.meta.thresholds, cfg = store.config;
    const recent = L.windows.slice(-8);
    if (!recent.length) {
      const o = offered(cfg), pct = o.utilization * 100;
      $("#hero").innerHTML = `${ring(null, "idle")}
        <h1>${esc(cfg.name)}</h1>
        <p class="ink2">${fmt(o.total, 1)} Mbit/s demandés sur un lien de ${fmt(o.capacity, 0)} Mbit/s · <span class="verdict s-${pct > 100 ? "crit" : pct > 85 ? "warn" : "ok"}">${fmt(pct, 0)} %</span></p>
        <div class="row" style="margin-top:18px"><button class="btn primary lg" id="go">${icon("play")}Démarrer</button><a class="btn lg" href="#/builder">Changer de scénario</a></div>`;
      $("#go")?.addEventListener("click", () => liveStart(store.config));
      return;
    }
    const agg = aggregate(recent), score = healthScore(agg, th), st = healthState(score);
    const title = { ok: "Réseau fluide", warn: "Qualité limite", crit: "Congestion", idle: "Mesure…" }[st];
    $("#hero").innerHTML = `${ring(score, st)}
      <h1>${title}</h1>
      <p class="ink2">${esc(cfg.name)} · ${clock(L.t)}</p>
      <div class="cls-rows">${CLASSES.map((c) => {
        const a = agg[c];
        if (!a.recv && !a.drops) return "";
        const s = worst(["latency", "jitter", "loss"].map((m) => status(th, c, m, a[m])));
        return `<div class="cls-row"><span class="dot c-${c}"></span><span>${CLS[c].label}</span><b>${auto(a.latency)} ms</b><b>${fmt(a.loss, 1)} %</b><span class="dot s-${s}" title="${WORD[s]}"></span></div>`;
      }).join("")}</div>`;
  }

  // ---------------------------------------------------------------- tuiles
  function renderKpis() {
    const L = store.live, th = store.meta.thresholds, W = L.windows.slice(-240);
    const agg = W.length ? aggregate(W.slice(-8)) : null;
    const key = store.config.flows.some((f) => f.type === "voice" && f.enabled !== false) ? "voice" : "video";
    const a = agg?.[key];
    const util = agg?.utilization;
    const lossSt = agg ? worst(CLASSES.filter((c) => agg[c].recv).map((c) => status(th, c, "loss", agg[c].loss))) : "idle";
    const mos = agg?.voice?.mos;
    const tile = (name, k, val, unit, st, series, color, max) => `<div class="panel kpi">
      <div class="k-top"><span>${name}</span>${k ? why(k) : ""}<span class="dot s-${st}" title="${WORD[st]}"></span></div>
      <div class="k-val">${val}<small>${unit}</small></div>
      ${spark(series, color, { max })}</div>`;
    const ser = (fn) => W.map(fn);
    $("#kpis").innerHTML =
      tile(`Latence ${CLS[key].label.toLowerCase()}`, "latency", a?.recv ? auto(a.latency) : "—", "ms", a?.recv ? status(th, key, "latency", a.latency) : "idle", ser((w) => w.classes[key].recv ? w.classes[key].latency : null), `var(--${key})`) +
      tile(`Jitter ${CLS[key].label.toLowerCase()}`, "jitter", a?.recv ? auto(a.jitter) : "—", "ms", a?.recv ? status(th, key, "jitter", a.jitter) : "idle", ser((w) => w.classes[key].recv ? w.classes[key].jitter : null), `var(--${key})`) +
      tile("Bande passante", "bandwidth", util != null ? fmt(util * 100, 0) : "—", "%", util == null ? "idle" : util < 0.85 ? "ok" : util < 0.97 ? "warn" : "crit", ser((w) => w.utilization * 100), "var(--ink-2)", 100) +
      tile("Pertes", "loss", agg ? fmt(agg.all.loss, 1) : "—", "%", lossSt, ser((w) => w.classes.all.loss), "var(--crit)") +
      tile("MOS voix", null, mos != null ? fmt(mos, 2) : "—", "/ 5", mos == null ? "idle" : mos >= 4 ? "ok" : mos >= 3.6 ? "warn" : "crit", ser((w) => w.classes.voice.mos), "var(--voice)", 5);
  }

  // ---------------------------------------------------------------- répartition + alertes
  function renderSide() {
    const L = store.live, cap = store.config.network.bandwidth_mbps;
    const agg = L.windows.length ? aggregate(L.windows.slice(-4)) : null;
    $("#cap").textContent = `lien ${fmt(cap, 0)} Mbit/s`;
    $("#split").innerHTML = CLASSES.map((c) => {
      const v = agg ? agg[c].throughput : 0, off = offered(store.config).per[c];
      return `<div class="split-row"><span class="dot c-${c}"></span><span>${CLS[c].label}</span>
        <div class="split-bar"><i style="width:${Math.min(100, (off / cap) * 100)}%;background:var(--${c});opacity:.18"></i><i style="width:${Math.min(100, (v / cap) * 100)}%;background:var(--${c})"></i></div>
        <b>${fmt(v, 1)}</b></div>`;
    }).join("") + `<div class="key" style="margin-top:10px"><span><i style="background:var(--muted);opacity:.3"></i>Demandé</span><span><i style="background:var(--muted)"></i>Reçu (Mbit/s)</span></div>`;
    const al = L.alerts.slice(0, 4);
    $("#al-n").textContent = L.alerts.length ? `${L.alerts.length}` : "";
    $("#alerts").innerHTML = al.length ? al.map((a) => `<div class="alert"><span class="dot s-${SEV[a.severity] || "idle"}"></span>
      <div><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></div><time>${clock(a.t)}</time></div>`).join("")
      : `<p class="muted small" style="margin:0">Aucune alerte. Elles apparaissent dès qu'un seuil est franchi.</p>`;
  }

  // ---------------------------------------------------------------- courbe
  let chart = null;
  function makeChart() {
    chart?.destroy();
    const th = store.meta.thresholds;
    const thr = { latency: [{ y: th.voice.latency[0], label: "seuil voix" }], jitter: [{ y: th.voice.jitter[0], label: "seuil voix" }],
      throughput: [{ y: store.config.network.bandwidth_mbps, label: "capacité" }], loss: [{ y: th.voice.loss[0], label: "seuil voix" }] }[metric];
    chart = new LineChart($("#chart"), { height: 260, unit: { latency: "ms", jitter: "ms", throughput: "Mbit/s", loss: "%" }[metric], thresholds: thr,
      empty: "Démarrez la simulation pour tracer les mesures." });
    renderChart();
  }
  function renderChart() {
    const W = store.live.windows.slice(-240);
    chart.set({ x: W.map((w) => w.t), series: CLASSES.filter((c) => store.config.flows.some((f) => f.type === c && f.enabled !== false)).map((c) => ({
      name: CLS[c].label, color: `var(--${c})`, width: 2,
      values: W.map((w) => { const v = w.classes[c]; return metric === "loss" || metric === "throughput" || v.recv ? v[metric] : null; }) })) });
  }
  $("#mseg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-m]");
    if (!b) return;
    metric = b.dataset.m;
    $("#mseg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    makeChart();
  });

  const all = () => { renderHero(); renderKpis(); renderSide(); renderChart(); };
  let last = 0;
  offs.push(on("tick", (m) => {
    scene.update(m.state, store.live.windows.at(-1));
    const now = performance.now();
    if (now - last > 300) { last = now; all(); }
  }));
  offs.push(on("live-reset", () => { scene.clearPackets(); all(); }));
  offs.push(on("live-status", renderHero));
  offs.push(on("config", (c) => { scene.setConfig(c); renderHero(); renderSide(); }));

  makeChart();
  all();
  if (store.live.state) scene.update(store.live.state, store.live.windows.at(-1));
  return () => { offs.forEach((f) => f()); scene.destroy(); chart?.destroy(); };
}
