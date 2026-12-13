// Écran 1 — Laboratoire : réglages à gauche, réseau 3D vivant + mesures à droite.

import { store, on, setConfig, presetConfig, clone, liveStart, livePause, liveResume, liveStop, liveSpeed } from "../store.js";
import { CLASSES, CLS, WORD, auto, clock, debounce, esc, fill, fmt, healthState, icon, status, why, worst } from "../ui.js";
import { aggregate, healthScore } from "../metrics.js";
import { codecKbps, offered } from "../model.js";
import { NetScene } from "../scene3d.js";
import { LineChart } from "../charts.js";

// ------------------------------------------------------------------ modèle simplifié : un groupe par classe
const UNIT = { voice: "appels", video: "Mbit/s", data: "Mbit/s" };
const RANGE = { voice: [1, 60, 1], video: [0.5, 16, 0.5], data: [0.5, 30, 0.5] };
const DEFAULT = { voice: 10, video: 3, data: 5 };

function groups(cfg) {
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

function buildFlows(g) {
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

// ------------------------------------------------------------------ écran
export default function lab(view) {
  let cfg = clone(store.config);
  let g = groups(cfg);
  let metric = "latency";
  const offs = [];

  view.innerHTML = `
  <div class="lab">
    <aside class="panel rail" id="rail"></aside>
    <section class="stage">
      <div class="panel scene-wrap">
        <div class="scene-head">
          <div class="status-line" id="status"></div>
          <span class="chip" id="clock">00:00</span>
        </div>
        <canvas class="scene" id="scene" aria-label="Réseau simulé en 3D : sources, routeur, lien WAN et serveur"></canvas>
        <div class="scene-legend">
          ${CLASSES.map((c) => `<span><i class="dot c-${c}"></i>${CLS[c].label}</span>`).join("")}
          <span><i class="dot s-crit"></i>Perdu</span>
        </div>
        <div class="scene-hint">Glisser pour tourner · double-clic pour recentrer</div>
        <div class="scene-tip hide" id="tip"></div>
      </div>
      <div class="panel metrics" id="metrics"></div>
      <div class="panel pad">
        <div class="chart-head">
          <div class="seg" id="mseg">
            ${[["latency", "Latence"], ["jitter", "Jitter"], ["throughput", "Débit"], ["loss", "Pertes"]].map(([k, l]) =>
              `<button type="button" data-m="${k}" class="${k === metric ? "on" : ""}">${l}</button>`).join("")}
          </div>
          <div class="legend">${CLASSES.map((c) => `<span class="c-${c}"><i></i>${CLS[c].label}</span>`).join("")}</div>
        </div>
        <div id="chart"></div>
      </div>
    </section>
  </div>`;

  const $ = (s) => view.querySelector(s);
  const rail = $("#rail");

  // ---------------------------------------------------------------- scène 3D
  const tip = $("#tip");
  const scene = new NetScene($("#scene"), { onHover: (h) => {
    if (!h) { tip.classList.add("hide"); return; }
    tip.innerHTML = tipHtml(h.id);
    tip.style.left = `${h.x}px`;
    tip.style.top = `${h.y}px`;
    tip.classList.remove("hide");
  } });
  scene.setConfig(cfg);

  function tipHtml(id) {
    const L = store.live, agg = aggregate(L.windows.slice(-8)), kv = (k, v) => `<div class="kv"><span>${k}</span><span>${v}</span></div>`;
    if (CLASSES.includes(id)) {
      const G = g[id], a = agg[id];
      return `<b>${CLS[id].label} · ${CLS[id].proto}</b>${kv("Flux", G.on ? G.n : "coupé")}${kv("Débit offert", `${fmt(groupRate(id, g[id]), 1)} Mbit/s`)}
        ${a?.recv ? kv("Latence", `${auto(a.latency)} ms`) + kv("Pertes", `${fmt(a.loss, 1)} %`) : ""}`;
    }
    if (id === "router") {
      const q = L.state?.queue || {}, sch = cfg.qos.enabled ? (cfg.qos.scheduler || "llq").toUpperCase() : "FIFO";
      return `<b>Routeur · ${sch}</b>${CLASSES.map((c) => kv(`File ${CLS[c].label.toLowerCase()}`, `${q[c] ?? 0} paquets`)).join("")}${kv("Buffer", `${cfg.network.buffer_pkts} paquets`)}`;
    }
    if (id === "wan") {
      const u = agg.utilization;
      return `<b>Lien WAN</b>${kv("Capacité", `${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s`)}${kv("Utilisation", u == null ? "—" : `${fmt(u * 100, 0)} %`)}${kv("Délai de base", `${fmt(cfg.network.base_latency_ms, 0)} ms`)}`;
    }
    if (id === "server") return `<b>Serveur</b>${kv("Débit reçu", `${auto(agg.all?.throughput)} Mbit/s`)}`;
    return `<b>Switch d'accès</b>${kv("Rôle", "regroupe les flux")}`;
  }

  // ---------------------------------------------------------------- rail de réglages
  function railHtml() {
    const L = store.live, running = L.status !== "idle";
    const o = offered(cfg), pct = o.utilization * 100;
    const presetId = cfg.preset || store.presets.find((p) => p.config.name === cfg.name)?.id || "";
    const seg = (cls) => (o.per[cls] / Math.max(o.total, o.capacity)) * 100;
    const [mn, mx, st] = [1, 100, 1];
    return `
      <div class="rail-sec">
        <div class="rail-label">Scénario</div>
        <select class="select" id="preset">
          ${presetId ? "" : `<option value="" selected>Réglages personnalisés</option>`}
          ${store.presets.map((p) => `<option value="${p.id}" ${p.id === presetId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
      </div>
      <div class="rail-sec">
        <div class="rail-label">Trafic</div>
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
                  flux × <b data-per>${fmt(G.per, c === "voice" ? 0 : 1)}</b> ${UNIT[c]}
                </span>
                <span data-tot>${fmt(groupRate(c, G), 1)} Mbit/s</span>
              </div>
              <input type="range" data-per-in min="${a}" max="${b}" step="${s}" value="${G.per}" class="c-${c}" style="--c:var(--${c})" aria-label="${CLS[c].label} par flux">
            </div>
          </div>`;
        }).join("")}
      </div>
      <div class="rail-sec">
        <div class="field-head"><span>Lien WAN</span><b id="bw-val">${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s</b></div>
        <input type="range" id="bw" min="${mn}" max="${mx}" step="${st}" value="${cfg.network.bandwidth_mbps}" aria-label="Bande passante du lien">
        <div class="load">
          <div class="load-bar" id="load-bar">
            ${CLASSES.map((c) => `<span style="width:${seg(c)}%;background:var(--${c})"></span>`).join("")}
            <i class="load-cap" style="left:${(o.capacity / Math.max(o.total, o.capacity)) * 100}%"></i>
          </div>
          <div class="load-text" id="load-text">${loadText(pct)}</div>
        </div>
      </div>
      <div class="rail-sec">
        <div class="rail-label"><span>Qualité de service ${why("qos")}</span></div>
        <div class="seg" id="qos" style="width:100%">
          <button type="button" data-q="0" class="${cfg.qos.enabled ? "" : "on"}" style="flex:1">Sans QoS</button>
          <button type="button" data-q="1" class="${cfg.qos.enabled ? "on" : ""}" style="flex:1">Avec QoS</button>
        </div>
      </div>
      <div class="rail-sec">
        <details class="more" id="more">
          <summary>Réglages avancés</summary>
          <div class="more-body">
            ${adv("base_latency_ms", "Délai de propagation", 0, 300, 5, "ms")}
            ${adv("jitter_ms", "Gigue du lien", 0, 50, 1, "ms")}
            ${adv("loss_pct", "Pertes du lien", 0, 10, 0.1, "%")}
            ${adv("buffer_pkts", "Buffer du routeur", 10, 500, 10, "paquets")}
            <div><div class="field-head"><span>Ordonnanceur QoS</span></div>
              <select class="select" id="sched" ${cfg.qos.enabled ? "" : "disabled"}>
                ${[["llq", "LLQ · voix prioritaire"], ["priority", "PQ · priorité stricte"], ["wfq", "WFQ · partage pondéré"]].map(([k, l]) =>
                  `<option value="${k}" ${(cfg.qos.scheduler || "llq") === k ? "selected" : ""}>${l}</option>`).join("")}
              </select></div>
            <div><div class="field-head"><span>Codec voix</span></div>
              <select class="select" id="codec">${Object.keys(store.meta.codecs).map((k) =>
                `<option ${(g.voice.tpl?.codec || "G.711") === k ? "selected" : ""}>${k}</option>`).join("")}</select></div>
            <div><div class="field-head"><span>Durée de la session</span><b id="dur-val">${fmt(cfg.duration, 0)} s</b></div>
              <input type="range" id="dur" min="5" max="120" step="5" value="${cfg.duration}" aria-label="Durée"></div>
          </div>
        </details>
      </div>
      <div class="rail-sec" id="actions">${actionsHtml()}</div>`;
  }

  function adv(k, label, mn, mx, st, unit) {
    return `<div><div class="field-head"><span>${label}</span><b data-adv-val="${k}">${fmt(cfg.network[k], st < 1 ? 1 : 0)} ${unit}</b></div>
      <input type="range" data-adv="${k}" data-unit="${unit}" min="${mn}" max="${mx}" step="${st}" value="${cfg.network[k]}" aria-label="${label}"></div>`;
  }

  function loadText(pct) {
    if (pct > 100) return `<span class="verdict s-crit">${fmt(pct, 0)} % du lien</span> · congestion attendue`;
    if (pct > 85) return `<span class="verdict s-warn">${fmt(pct, 0)} % du lien</span> · proche de la saturation`;
    return `<span class="verdict s-ok">${fmt(pct, 0)} % du lien</span> · marge suffisante`;
  }

  function actionsHtml() {
    const L = store.live;
    const speed = `<div class="seg" id="speed" aria-label="Vitesse">${[1, 2, 4].map((s) =>
      `<button type="button" data-s="${s}" class="${L.speed === s ? "on" : ""}">×${s}</button>`).join("")}</div>`;
    if (L.status === "idle") return `<div class="row spread"><button class="btn primary lg" id="go" style="flex:1">${icon("play")}Lancer la simulation</button>${speed}</div>`;
    const paused = L.status === "paused";
    return `<div class="row spread">
      <button class="btn lg" id="${paused ? "resume" : "pause"}" style="flex:1">${icon(paused ? "play" : "pause")}${paused ? "Reprendre" : "Pause"}</button>
      <button class="btn lg danger" id="stop">${icon("stop")}Terminer</button>
    </div><div class="row spread" style="margin-top:10px"><span class="small muted">Les réglages s'appliquent en direct.</span>${speed}</div>`;
  }

  function renderRail() {
    const open = rail.querySelector("#more")?.open;
    rail.innerHTML = railHtml();
    if (open) rail.querySelector("#more").open = true;
    rail.querySelectorAll("input[type=range]").forEach(fill);
  }

  // mise à jour légère (sans reconstruire le rail) pendant le glissement d'un curseur
  function refreshLoad() {
    const o = offered(cfg);
    const spans = rail.querySelectorAll("#load-bar span");
    CLASSES.forEach((c, i) => { spans[i].style.width = `${(o.per[c] / Math.max(o.total, o.capacity)) * 100}%`; });
    rail.querySelector("#load-bar .load-cap").style.left = `${(o.capacity / Math.max(o.total, o.capacity)) * 100}%`;
    rail.querySelector("#load-text").innerHTML = loadText(o.utilization * 100);
    for (const c of CLASSES) rail.querySelector(`.flow[data-c="${c}"] [data-tot]`).textContent = `${fmt(groupRate(c, g[c]), 1)} Mbit/s`;
    if (store.live.status === "idle") renderStatus();
  }

  const commit = debounce(() => setConfig(cfg), 220);
  function change({ flows = false, rerender = false } = {}) {
    if (flows) cfg.flows = buildFlows(g);
    delete cfg.preset;
    cfg.name = "Scénario personnalisé";
    scene.setConfig(cfg);
    if (rerender) renderRail(); else refreshLoad();
    commit();
  }

  rail.addEventListener("input", (e) => {
    const t = e.target;
    if (t.type === "range") fill(t);
    const flow = t.closest(".flow");
    if (flow && t.matches("[data-per-in]")) {
      const c = flow.dataset.c;
      g[c].per = +t.value;
      flow.querySelector("[data-per]").textContent = fmt(+t.value, c === "voice" ? 0 : 1);
      return change({ flows: true });
    }
    if (t.id === "bw") { cfg.network.bandwidth_mbps = +t.value; rail.querySelector("#bw-val").textContent = `${fmt(+t.value, 0)} Mbit/s`; return change(); }
    if (t.dataset.adv) {
      const k = t.dataset.adv; cfg.network[k] = +t.value;
      rail.querySelector(`[data-adv-val="${k}"]`).textContent = `${fmt(+t.value, +t.step < 1 ? 1 : 0)} ${t.dataset.unit}`;
      return change();
    }
    if (t.id === "dur") { cfg.duration = +t.value; rail.querySelector("#dur-val").textContent = `${t.value} s`; return change(); }
  });

  rail.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "preset" && t.value) {
      cfg = presetConfig(t.value);
      cfg.preset = t.value;
      g = groups(cfg);
      cfg.flows = buildFlows(g);
      scene.setConfig(cfg);
      renderRail(); renderStatus();
      setConfig(cfg);
      return;
    }
    if (t.matches("[data-on]")) { g[t.closest(".flow").dataset.c].on = t.checked; return change({ flows: true, rerender: true }); }
    if (t.id === "sched") { cfg.qos.scheduler = t.value; return change({ rerender: true }); }
    if (t.id === "codec") { g.voice.tpl = { ...(g.voice.tpl || {}), codec: t.value }; return change({ flows: true, rerender: true }); }
  });

  rail.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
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
    if (b.dataset.s) { liveSpeed(+b.dataset.s); return; }
    if (b.id === "go") { setConfig(cfg, { patchLive: false }); scene.clearPackets(); chartData.length = 0; liveStart(store.config); return; }
    if (b.id === "pause") return livePause();
    if (b.id === "resume") return liveResume();
    if (b.id === "stop") return liveStop();
  });

  // ---------------------------------------------------------------- statut + mesures
  function renderStatus() {
    const L = store.live, el = $("#status");
    if (L.status === "idle" || !L.windows.length) {
      const pct = offered(cfg).utilization * 100;
      const st = pct > 100 ? "crit" : pct > 85 ? "warn" : "ok";
      el.innerHTML = `<h2><span class="dot s-idle"></span>Prêt</h2><p>${pct > 100
        ? `Le trafic demandé dépasse le lien de ${fmt(pct - 100, 0)} %. Lancez pour voir la congestion se former.`
        : st === "warn" ? "Le lien sera presque plein : surveillez la file du routeur." : "Le lien a de la marge. Augmentez le trafic pour provoquer une congestion."}</p>`;
      return;
    }
    const th = store.meta.thresholds, agg = aggregate(L.windows.slice(-8));
    const score = healthScore(agg, th), st = healthState(score);
    const title = { ok: "Réseau fluide", warn: "Qualité limite", crit: "Congestion", idle: "Mesure en cours" }[st];
    el.innerHTML = `<h2><span class="dot s-${st} ${L.status === "running" ? "live" : ""}"></span>${title}</h2><p>${sentence(agg, th)}</p>`;
  }

  function sentence(agg, th) {
    const v = agg.voice, util = agg.utilization ?? 0, lossAll = agg.all.loss ?? 0;
    const qos = cfg.qos.enabled;
    if (lossAll > 1 && util > 0.95) {
      return qos && v?.recv && (v.loss ?? 0) < 1
        ? `Le lien sature, mais la QoS protège la voix : ${fmt(lossAll, 1)} % de pertes portées par la vidéo et la data.`
        : `Le buffer du routeur déborde : ${fmt(lossAll, 1)} % des paquets sont perdus.`;
    }
    if (v?.recv && status(th, "voice", "latency", v.latency) !== "ok") return `La voix attend ${fmt(v.queue_delay, 0)} ms dans la file du routeur.`;
    if (util > 0.85) return `Le lien est occupé à ${fmt(util * 100, 0)} %. Les files commencent à se remplir.`;
    return "Tous les flux respectent leurs seuils de qualité.";
  }

  function renderMetrics() {
    const L = store.live, th = store.meta.thresholds;
    const agg = L.windows.length ? aggregate(L.windows.slice(-8)) : null;
    const key = g.voice.on ? "voice" : g.video.on ? "video" : "data";
    const a = agg?.[key];
    const lossSt = agg ? worst(CLASSES.filter((c) => agg[c].recv).map((c) => status(th, c, "loss", agg[c].loss))) : "idle";
    const util = agg?.utilization;
    const utilSt = util == null ? "idle" : util < 0.85 ? "ok" : util < 0.97 ? "warn" : "crit";
    const card = (name, k, val, unit, st, note) => `<div class="metric">
      <div class="m-name">${name} ${why(k)}</div>
      <div class="m-val">${val}<small>${unit}</small></div>
      <div class="m-state"><span class="dot s-${st}"></span>${st === "idle" ? note || "En attente" : `${WORD[st]}${note ? ` · ${note}` : ""}`}</div></div>`;
    $("#metrics").innerHTML =
      card(`Latence ${CLS[key].label.toLowerCase()}`, "latency", a?.recv ? auto(a.latency) : "—", "ms", a?.recv ? status(th, key, "latency", a.latency) : "idle", `seuil ${fmt(th[key].latency[0], 0)} ms`) +
      card(`Jitter ${CLS[key].label.toLowerCase()}`, "jitter", a?.recv ? auto(a.jitter) : "—", "ms", a?.recv ? status(th, key, "jitter", a.jitter) : "idle", `seuil ${fmt(th[key].jitter[0], 0)} ms`) +
      card("Débit reçu", "bandwidth", agg ? auto(agg.all.throughput) : "—", `/ ${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s`, utilSt, util != null ? `lien à ${fmt(util * 100, 0)} %` : "") +
      card("Pertes", "loss", agg ? fmt(agg.all.loss, 1) : "—", "%", lossSt, agg && a?.mos != null && key === "voice" ? `MOS voix ${fmt(a.mos, 1)}` : "");
  }

  // ---------------------------------------------------------------- graphique
  let chart = null;
  const chartData = [];
  const CHART = {
    latency: { unit: "ms", th: (th) => [{ y: th.voice.latency[0], label: "seuil voix" }] },
    jitter: { unit: "ms", th: (th) => [{ y: th.voice.jitter[0], label: "seuil voix" }] },
    throughput: { unit: "Mbit/s", th: () => [{ y: cfg.network.bandwidth_mbps, label: "capacité" }] },
    loss: { unit: "%", th: (th) => [{ y: th.voice.loss[0], label: "seuil voix" }] },
  };
  function makeChart() {
    chart?.destroy();
    chart = new LineChart($("#chart"), { height: 220, unit: CHART[metric].unit, thresholds: CHART[metric].th(store.meta.thresholds),
      empty: "Lancez la simulation pour tracer les mesures." });
    renderChart();
  }
  function renderChart() {
    const W = store.live.windows.slice(-240);
    chart.set({
      x: W.map((w) => w.t),
      series: CLASSES.filter((c) => g[c].on).map((c) => ({
        name: CLS[c].label, color: `var(--${c})`, width: 2,
        values: W.map((w) => { const v = w.classes[c]; return metric === "loss" ? v.loss : v.recv || metric === "throughput" ? v[metric] : null; }),
      })),
    });
  }
  $("#mseg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-m]");
    if (!b) return;
    metric = b.dataset.m;
    $("#mseg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    makeChart();
  });

  // ---------------------------------------------------------------- événements temps réel
  let lastFrame = 0;
  offs.push(on("tick", (m) => {
    const L = store.live;
    scene.update(m.state, L.windows.at(-1));
    $("#clock").textContent = clock(L.t);
    const now = performance.now();
    if (now - lastFrame > 240) { lastFrame = now; renderStatus(); renderMetrics(); renderChart(); }
    if (cfg.duration && L.t >= cfg.duration && L.status === "running") liveStop();
  }));
  offs.push(on("live-reset", () => { scene.clearPackets(); renderChart(); }));
  offs.push(on("live-status", () => { const a = rail.querySelector("#actions"); if (a) a.innerHTML = actionsHtml(); }));
  offs.push(on("live-summary", (m) => {
    const s = m.summary.health;
    $("#status").innerHTML = `<h2><span class="dot s-${healthState(s.score)}"></span>Session terminée · ${fmt(s.score, 0)}/100</h2>
      <p>${esc(s.label)}. <a href="#/results">Voir les résultats</a></p>`;
  }));

  renderRail();
  renderStatus();
  renderMetrics();
  makeChart();
  $("#clock").textContent = clock(store.live.t);
  if (store.live.state) scene.update(store.live.state, store.live.windows.at(-1));

  return () => { offs.forEach((f) => f()); scene.destroy(); chart?.destroy(); };
}
