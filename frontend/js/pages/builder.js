// Interface 3 — Scenario Builder : choisir un scénario, régler trafic / réseau / QoS, lancer.

import { store, on, setConfig, presetConfig, clone, liveStart, setResult } from "../store.js";
import { API } from "../api.js";
import { CLASSES, CLS, busy, esc, fill, fmt, icon, toast, why, debounce } from "../ui.js";
import { codecKbps, offered } from "../model.js";

const UNIT = { voice: "appels", video: "Mbit/s", data: "Mbit/s" };
const RANGE = { voice: [1, 60, 1], video: [0.5, 16, 0.5], data: [0.5, 30, 0.5] };
const DEFAULT = { voice: 10, video: 3, data: 5 };

export function groups(cfg) {
  const g = {};
  for (const c of CLASSES) {
    const fl = cfg.flows.filter((f) => f.type === c);
    const val = (f) => (c === "voice" ? f.calls : f.rate_mbps);
    g[c] = {
      on: fl.some((f) => f.enabled !== false),
      n: Math.max(1, fl.length),
      per: fl.length ? +(fl.reduce((a, f) => a + (+val(f) || 0), 0) / fl.length).toFixed(1) : DEFAULT[c],
      tpl: fl[0] || null,
    };
  }
  return g;
}

export function buildFlows(g) {
  const out = [];
  for (const c of CLASSES) {
    const G = g[c], t = G.tpl || {};
    for (let i = 0; i < G.n; i++) {
      const f = { id: `${c}-${i + 1}`, type: c, enabled: G.on };
      if (c === "voice") Object.assign(f, { name: `Appels VoIP ${i + 1}`, codec: t.codec || "G.711", calls: Math.round(G.per) });
      if (c === "video") Object.assign(f, { name: `Flux vidéo ${i + 1}`, rate_mbps: G.per, fps: t.fps || 30, profile: "custom" });
      if (c === "data") Object.assign(f, { name: `Transfert data ${i + 1}`, rate_mbps: G.per, protocol: t.protocol || "tcp" });
      out.push(f);
    }
  }
  return out;
}

const groupRate = (c, G) => (c === "voice" ? (G.per * G.n * codecKbps(G.tpl?.codec || "G.711")) / 1000 : G.per * G.n);

export default function builder(view) {
  let cfg = clone(store.config);
  let g = groups(cfg);
  const offs = [];

  view.innerHTML = `
    <div class="stack">
      <section>
        <div class="sec-head"><h2>Scénarios</h2><span class="muted small">Un clic charge le scénario, vous pouvez ensuite tout ajuster.</span></div>
        <div class="presets" id="presets"></div>
      </section>
      <section class="builder" id="editor"></section>
    </div>`;
  const $ = (s) => view.querySelector(s);

  function presetsHtml() {
    const cur = cfg.preset || store.presets.find((p) => p.config.name === cfg.name)?.id;
    return store.presets.map((p) => {
      const o = offered(p.config), pct = o.utilization * 100;
      return `<button type="button" class="preset ${p.id === cur ? "on" : ""}" data-p="${p.id}">
        <span class="p-num">${p.number ?? ""}</span>
        <b>${esc(p.name)}</b>
        <span class="p-meta">${esc(p.tag || "")}</span>
        <span class="p-load"><i style="width:${Math.min(100, pct / 1.5)}%;background:var(${pct > 100 ? "--crit" : pct > 85 ? "--warn" : "--ok"})"></i></span>
        <span class="p-pct">${fmt(pct, 0)} % du lien</span>
      </button>`;
    }).join("");
  }

  function editorHtml() {
    const o = offered(cfg), base = Math.max(o.total, o.capacity);
    const adv = (k, label, mn, mx, st, unit) => `<div class="fld"><div class="field-head"><span>${label}</span><b data-adv-val="${k}">${fmt(cfg.network[k], st < 1 ? 1 : 0)} ${unit}</b></div>
      <input type="range" data-adv="${k}" data-unit="${unit}" min="${mn}" max="${mx}" step="${st}" value="${cfg.network[k]}" aria-label="${label}"></div>`;
    return `
      <div class="panel b-col">
        <h3 class="b-title">Trafic</h3>
        ${CLASSES.map((c) => {
          const G = g[c], [a, b, s] = RANGE[c];
          const proto = c === "data" && G.tpl?.protocol === "udp" ? CLS.data.protoUdp : CLS[c].proto;
          return `<div class="flow ${G.on ? "" : "off"}" data-c="${c}">
            <div class="flow-head">
              <span class="dot c-${c}"></span><span class="name">${CLS[c].label}</span><span class="proto">${proto}</span>
              <label class="switch"><input type="checkbox" data-on ${G.on ? "checked" : ""} aria-label="Activer ${CLS[c].label}"><span class="track"></span></label>
            </div>
            <div class="flow-body">
              <div class="flow-val">
                <span class="row" style="gap:8px">
                  <span class="stepper" aria-label="Nombre de flux"><button type="button" data-n="-1" aria-label="Retirer un flux">−</button><span>${G.n}</span><button type="button" data-n="1" aria-label="Ajouter un flux">+</button></span>
                  × <b data-per>${fmt(G.per, c === "voice" ? 0 : 1)}</b> ${UNIT[c]}
                </span>
                <span data-tot>${fmt(groupRate(c, G), 1)} Mbit/s</span>
              </div>
              <input type="range" data-per-in min="${a}" max="${b}" step="${s}" value="${G.per}" style="--c:var(--${c})" aria-label="${CLS[c].label} par flux">
            </div>
          </div>`;
        }).join("")}
        <div class="fld"><div class="field-head"><span>Codec voix</span></div>
          <select class="select" id="codec">${Object.keys(store.meta.codecs).map((k) => `<option ${(g.voice.tpl?.codec || "G.711") === k ? "selected" : ""}>${k}</option>`).join("")}</select></div>
      </div>
      <div class="panel b-col">
        <h3 class="b-title">Réseau</h3>
        <div class="fld"><div class="field-head"><span>Bande passante du lien</span><b id="bw-val">${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s</b></div>
          <input type="range" id="bw" min="1" max="100" step="1" value="${cfg.network.bandwidth_mbps}" aria-label="Bande passante"></div>
        <div class="load">
          <div class="load-bar" id="load-bar">${CLASSES.map((c) => `<span style="width:${(o.per[c] / base) * 100}%;background:var(--${c})"></span>`).join("")}
            <i class="load-cap" style="left:${(o.capacity / base) * 100}%"></i></div>
          <div class="load-text" id="load-text">${loadText(o.utilization * 100)}</div>
        </div>
        ${adv("base_latency_ms", "Délai de propagation", 0, 300, 5, "ms")}
        ${adv("jitter_ms", "Gigue du lien", 0, 50, 1, "ms")}
        ${adv("loss_pct", "Pertes du lien", 0, 10, 0.1, "%")}
        ${adv("buffer_pkts", "Buffer du routeur", 10, 500, 10, "paquets")}
      </div>
      <div class="panel b-col">
        <h3 class="b-title">QoS ${why("qos")}</h3>
        <div class="seg" id="qos" style="width:100%">
          <button type="button" data-q="0" class="${cfg.qos.enabled ? "" : "on"}" style="flex:1">Sans QoS</button>
          <button type="button" data-q="1" class="${cfg.qos.enabled ? "on" : ""}" style="flex:1">Avec QoS</button>
        </div>
        <div class="fld"><div class="field-head"><span>Ordonnanceur</span></div>
          <select class="select" id="sched" ${cfg.qos.enabled ? "" : "disabled"}>
            ${[["llq", "LLQ · voix prioritaire"], ["priority", "PQ · priorité stricte"], ["wfq", "WFQ · partage pondéré"]].map(([k, l]) =>
              `<option value="${k}" ${(cfg.qos.scheduler || "llq") === k ? "selected" : ""}>${l}</option>`).join("")}
          </select></div>
        <div class="fld"><div class="field-head"><span>Durée de la session</span><b id="dur-val">${fmt(cfg.duration, 0)} s</b></div>
          <input type="range" id="dur" min="5" max="120" step="5" value="${cfg.duration}" aria-label="Durée"></div>
        <div class="b-actions">
          <button class="btn primary lg block" data-a="live">${icon("play")}Démarrer en direct</button>
          <div class="row" style="gap:8px">
            <button class="btn block" style="flex:1" data-a="quick">Simulation rapide</button>
            <button class="btn block" style="flex:1" data-a="compare">${icon("compare")}Sans / avec QoS</button>
          </div>
        </div>
      </div>`;
  }

  function loadText(pct) {
    if (pct > 100) return `<span class="verdict s-crit">${fmt(pct, 0)} % du lien</span> · congestion attendue`;
    if (pct > 85) return `<span class="verdict s-warn">${fmt(pct, 0)} % du lien</span> · proche de la saturation`;
    return `<span class="verdict s-ok">${fmt(pct, 0)} % du lien</span> · marge suffisante`;
  }

  function render() {
    $("#presets").innerHTML = presetsHtml();
    $("#editor").innerHTML = editorHtml();
    view.querySelectorAll("input[type=range]").forEach(fill);
  }

  function refreshLoad() {
    const o = offered(cfg), base = Math.max(o.total, o.capacity);
    const spans = view.querySelectorAll("#load-bar span");
    CLASSES.forEach((c, i) => { spans[i].style.width = `${(o.per[c] / base) * 100}%`; });
    $("#load-bar .load-cap").style.left = `${(o.capacity / base) * 100}%`;
    $("#load-text").innerHTML = loadText(o.utilization * 100);
    for (const c of CLASSES) view.querySelector(`.flow[data-c="${c}"] [data-tot]`).textContent = `${fmt(groupRate(c, g[c]), 1)} Mbit/s`;
  }

  const commit = debounce(() => setConfig(cfg), 220);
  let own = false;
  function change({ flows = false, rerender = false } = {}) {
    if (flows) cfg.flows = buildFlows(g);
    delete cfg.preset;
    cfg.name = "Scénario personnalisé";
    if (rerender) render(); else refreshLoad();
    own = true;
    commit();
  }

  view.addEventListener("input", (e) => {
    const t = e.target;
    if (t.type === "range") fill(t);
    const flow = t.closest(".flow");
    if (flow && t.matches("[data-per-in]")) {
      const c = flow.dataset.c;
      g[c].per = +t.value;
      flow.querySelector("[data-per]").textContent = fmt(+t.value, c === "voice" ? 0 : 1);
      return change({ flows: true });
    }
    if (t.id === "bw") { cfg.network.bandwidth_mbps = +t.value; $("#bw-val").textContent = `${fmt(+t.value, 0)} Mbit/s`; return change(); }
    if (t.dataset.adv) {
      const k = t.dataset.adv; cfg.network[k] = +t.value;
      view.querySelector(`[data-adv-val="${k}"]`).textContent = `${fmt(+t.value, +t.step < 1 ? 1 : 0)} ${t.dataset.unit}`;
      return change();
    }
    if (t.id === "dur") { cfg.duration = +t.value; $("#dur-val").textContent = `${t.value} s`; return change(); }
  });

  view.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-on]")) { g[t.closest(".flow").dataset.c].on = t.checked; return change({ flows: true, rerender: true }); }
    if (t.id === "sched") { cfg.qos.scheduler = t.value; return change({ rerender: true }); }
    if (t.id === "codec") { g.voice.tpl = { ...(g.voice.tpl || {}), codec: t.value }; return change({ flows: true, rerender: true }); }
  });

  view.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.p) {
      cfg = presetConfig(b.dataset.p);
      cfg.preset = b.dataset.p;
      g = groups(cfg);
      render();
      own = true;
      setConfig(cfg);
      toast(`Scénario « ${esc(cfg.name)} » chargé.`);
      return;
    }
    if (b.dataset.n) {
      const c = b.closest(".flow").dataset.c;
      g[c].n = Math.min(8, Math.max(1, g[c].n + +b.dataset.n));
      return change({ flows: true, rerender: true });
    }
    if (b.dataset.q != null) {
      cfg.qos.enabled = b.dataset.q === "1";
      if (cfg.qos.enabled && !cfg.qos.scheduler) cfg.qos.scheduler = "llq";
      return change({ rerender: true });
    }
    if (b.dataset.a === "live") { setConfig(cfg, { patchLive: false }); liveStart(store.config); location.hash = "#/topology"; return; }
    if (b.dataset.a === "quick") return busy(b, async () => {
      try {
        setConfig(cfg, { patchLive: false });
        const r = await API.simulate(store.config);
        setResult({ config: r.config, summary: r.summary, timeline: r.timeline, advisor: r.advisor, history_id: r.history_id, source: "batch" });
        store.lastCompare = null;
        location.hash = "#/analysis";
      } catch (err) { toast(err.message, "crit"); }
    });
    if (b.dataset.a === "compare") return busy(b, async () => {
      try {
        setConfig(cfg, { patchLive: false });
        const sched = cfg.qos.enabled ? cfg.qos.scheduler || "llq" : "llq";
        const r = await API.compare(store.config, ["fifo", sched]);
        const last = r.runs.at(-1);
        setResult({ config: last.config, summary: last.summary, timeline: last.timeline, advisor: r.advisor_after || r.advisor, history_id: r.history_id, source: "compare" });
        store.lastCompare = { ...r, forConfig: last.config };
        location.hash = "#/analysis";
      } catch (err) { toast(err.message, "crit"); }
    });
  });

  // la QoS peut aussi changer depuis la barre de contrôle : on resynchronise
  offs.push(on("config", (c) => {
    if (own) { own = false; return; }
    cfg = clone(c); g = groups(cfg); render();
  }));

  render();
  return () => offs.forEach((f) => f());
}
