// Interface 2 — Topologie : réseau 3D complet (sources → switch → R1 → WAN → R2 → récepteurs),
// inspecteur de l'équipement sélectionné avec réglages à chaud, tableau des flux.

import { store, on, setConfig, clone } from "../store.js";
import { CLASSES, CLS, WORD, auto, debounce, esc, fill, fmt, icon, status, worst } from "../ui.js";
import { aggregate } from "../metrics.js";
import { flowRate, newFlow, offered } from "../model.js";
import { NetScene } from "../scene3d.js";

const NAME = { switch: "Switch d'accès", router: "Routeur R1", wan: "Lien WAN", r2: "Routeur R2",
  rx_voice: "Passerelle VoIP", rx_video: "Clients vidéo", rx_data: "Serveurs data" };
const ADD = { voice: "Voix", video: "Vidéo", data: "Data" };

export default function topology(view) {
  let sel = "router";
  const offs = [];
  let cfg = clone(store.config);

  view.innerHTML = `
    <div class="topo">
      <div class="panel scene-wrap topo-scene">
        <div class="scene-head">
          <div class="row" style="gap:8px">${CLASSES.map((c) => `<button class="btn sm" data-add="${c}" title="Ajouter un flux ${ADD[c].toLowerCase()}">${icon("plus")}<span class="dot c-${c}"></span>${ADD[c]}</button>`).join("")}</div>
          <span class="chip" id="t-status"></span>
        </div>
        <canvas class="scene" id="scene" aria-label="Topologie réseau en 3D"></canvas>
        <div class="scene-legend">${CLASSES.map((c) => `<span><i class="dot c-${c}"></i>${CLS[c].label}</span>`).join("")}<span><i class="dot s-crit"></i>Perdu</span></div>
        <div class="scene-hint">Cliquer un équipement · glisser pour tourner</div>
      </div>
      <aside class="panel inspector" id="insp"></aside>
    </div>
    <div class="panel" style="margin-top:20px"><table class="t flows" id="flows"></table></div>`;
  const $ = (s) => view.querySelector(s);

  const scene = new NetScene($("#scene"), { onSelect: (id) => { sel = id || "router"; scene.select(sel); renderInsp(); } });
  scene.setConfig(cfg);
  scene.select(sel);

  const commit = debounce(() => setConfig(cfg), 200);
  let own = false;
  const apply = () => { own = true; scene.setConfig(cfg); commit(); };

  // ---------------------------------------------------------------- inspecteur
  const kv = (k, v, st) => `<div class="kv"><span>${k}</span><b>${v}${st ? ` <span class="dot s-${st}"></span>` : ""}</b></div>`;
  const slider = (attr, label, val, mn, mx, st, unit, d = 0) => `<div class="fld"><div class="field-head"><span>${label}</span><b data-val="${attr}">${fmt(val, d)} ${unit}</b></div>
    <input type="range" ${attr} min="${mn}" max="${mx}" step="${st}" value="${val}" data-unit="${unit}" data-d="${d}" aria-label="${label}"></div>`;

  function renderInsp() {
    const L = store.live, th = store.meta.thresholds, agg = aggregate(L.windows.slice(-8)), has = L.windows.length > 0;
    const n = cfg.network, o = offered(cfg);
    let h = "";
    const cls = CLASSES.includes(sel) ? sel : sel.startsWith("rx_") ? sel.slice(3) : null;

    if (CLASSES.includes(sel)) {
      const fl = cfg.flows.filter((f) => f.type === sel);
      h = `<div class="i-head"><span class="dot c-${sel}"></span><h2>Sources ${CLS[sel].label.toLowerCase()}</h2><span class="chip">${CLS[sel].proto}</span></div>
        ${fl.length ? fl.map((f) => `<div class="i-flow" data-id="${f.id}">
          <div class="row spread"><b class="i-fname">${esc(f.name)}</b>
            <label class="switch"><input type="checkbox" data-en ${f.enabled !== false ? "checked" : ""} aria-label="Activer ${esc(f.name)}"><span class="track"></span></label></div>
          ${sel === "voice" ? slider("data-calls", "Appels", f.calls, 1, 60, 1, "appels") : slider("data-rate", "Débit", f.rate_mbps, 0.5, sel === "video" ? 16 : 30, 0.5, "Mbit/s", 1)}
        </div>`).join("") : `<p class="muted">Aucune source. Ajoutez-en une avec le bouton au-dessus de la scène.</p>`}
        ${kv("Débit offert", `${fmt(o.per[sel], 1)} Mbit/s`)}`;
    } else if (sel === "router") {
      const q = L.state?.queue || {}, lim = L.state?.queue_limits || {};
      h = `<div class="i-head"><h2>Routeur R1</h2><span class="chip">goulot</span></div>
        <div class="seg" id="i-qos" style="width:100%">${[["fifo", "FIFO"], ["priority", "PQ"], ["wfq", "WFQ"], ["llq", "LLQ"]].map(([k, l]) =>
          `<button type="button" data-q="${k}" style="flex:1" class="${(cfg.qos.enabled ? cfg.qos.scheduler || "llq" : "fifo") === k ? "on" : ""}">${l}</button>`).join("")}</div>
        <div class="queues">${CLASSES.map((c) => {
          const v = q[c] || 0, m = lim[c] || lim.total || n.buffer_pkts, f = Math.min(1, v / Math.max(1, m));
          return `<div class="qrow"><span>${CLS[c].label}</span><div class="qbar"><i style="width:${f * 100}%;background:var(${f > 0.85 ? "--crit" : `--${c}`})"></i></div><b>${v}</b></div>`;
        }).join("")}</div>
        ${slider("data-net=buffer_pkts", "Buffer", n.buffer_pkts, 10, 500, 10, "paquets")}
        ${kv("Paquets rejetés", L.state ? fmt(L.state.drops.buffer + L.state.drops.policer, 0) : "—")}`;
    } else if (sel === "wan") {
      const u = has ? agg.utilization : null;
      h = `<div class="i-head"><h2>Lien WAN</h2></div>
        ${kv("Utilisation", u == null ? "—" : `${fmt(u * 100, 0)} %`, u == null ? null : u < 0.85 ? "ok" : u < 0.97 ? "warn" : "crit")}
        ${kv("Demandé", `${fmt(o.total, 1)} Mbit/s`)}
        ${slider("data-net=bandwidth_mbps", "Bande passante", n.bandwidth_mbps, 1, 100, 1, "Mbit/s")}
        ${slider("data-net=base_latency_ms", "Délai", n.base_latency_ms, 0, 300, 5, "ms")}
        ${slider("data-net=jitter_ms", "Gigue", n.jitter_ms, 0, 50, 1, "ms")}
        ${slider("data-net=loss_pct", "Pertes", n.loss_pct, 0, 10, 0.1, "%", 1)}`;
    } else if (cls) {
      const a = agg[cls];
      h = `<div class="i-head"><span class="dot c-${cls}"></span><h2>${NAME[sel]}</h2></div>
        ${has && a.recv ? kv("Débit reçu", `${fmt(a.throughput, 2)} Mbit/s`) + kv("Latence", `${auto(a.latency)} ms`, status(th, cls, "latency", a.latency))
          + kv("Jitter", `${auto(a.jitter)} ms`, status(th, cls, "jitter", a.jitter)) + kv("Pertes", `${fmt(a.loss, 1)} %`, status(th, cls, "loss", a.loss))
          + (cls === "voice" && a.mos != null ? kv("MOS", fmt(a.mos, 2), a.mos >= 4 ? "ok" : a.mos >= 3.6 ? "warn" : "crit") : "")
          : `<p class="muted">Les mesures apparaissent pendant la simulation.</p>`}`;
    } else {
      const a = agg.all;
      h = `<div class="i-head"><h2>${NAME[sel]}</h2></div>
        ${kv("Débit offert", `${fmt(o.total, 1)} Mbit/s`)}${has ? kv("Débit livré", `${fmt(a.throughput, 2)} Mbit/s`) + kv("Latence moyenne", `${auto(a.latency)} ms`) : ""}`;
    }
    $("#insp").innerHTML = h;
    $("#insp").querySelectorAll("input[type=range]").forEach(fill);
  }

  $("#insp").addEventListener("input", (e) => {
    const t = e.target;
    if (t.type !== "range") return;
    fill(t);
    const lbl = t.closest(".fld").querySelector("[data-val]");
    lbl.textContent = `${fmt(+t.value, +t.dataset.d)} ${t.dataset.unit}`;
    if (t.dataset.net) cfg.network[t.dataset.net] = +t.value;
    const fid = t.closest("[data-id]")?.dataset.id, f = cfg.flows.find((x) => x.id === fid);
    if (f && t.hasAttribute("data-calls")) f.calls = +t.value;
    if (f && t.hasAttribute("data-rate")) f.rate_mbps = +t.value;
    cfg.name = cfg.name || "Scénario personnalisé";
    apply();
    renderFlows();
  });
  $("#insp").addEventListener("change", (e) => {
    if (!e.target.matches("[data-en]")) return;
    const f = cfg.flows.find((x) => x.id === e.target.closest("[data-id]").dataset.id);
    f.enabled = e.target.checked;
    apply(); renderFlows();
  });
  $("#insp").addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]");
    if (!b) return;
    cfg.qos.enabled = b.dataset.q !== "fifo";
    if (cfg.qos.enabled) cfg.qos.scheduler = b.dataset.q;
    own = true; setConfig(cfg); scene.setConfig(cfg); renderInsp();
  });

  // ---------------------------------------------------------------- tableau des flux
  function renderFlows() {
    const th = store.meta.thresholds, byId = Object.fromEntries((store.live.state?.flows || []).map((f) => [f.id, f]));
    $("#flows").innerHTML = `<thead><tr><th>Flux</th><th>Classe</th><th class="r">Offert</th><th class="r">Reçus</th><th class="r">Latence</th><th class="r">Jitter</th><th class="r">Pertes</th><th></th></tr></thead>
      <tbody>${cfg.flows.map((f) => {
        const s = byId[f.id], st = s?.recv ? worst(["latency", "jitter", "loss"].map((m) => status(th, f.type, m, s[m]))) : "idle";
        return `<tr class="${f.enabled === false ? "off" : ""}"><td class="cls"><span class="dot s-${st}" title="${WORD[st]}" style="margin-right:8px"></span>${esc(f.name)}</td>
          <td><span class="chip"><span class="dot c-${f.type}" style="margin-right:6px"></span>${CLS[f.type].label}</span></td>
          <td class="r">${fmt(flowRate(f), 2)} <span class="muted small">Mbit/s</span></td>
          <td class="r">${s?.recv != null ? fmt(s.recv, 0) : "—"}</td>
          <td class="r">${s?.latency != null ? auto(s.latency) : "—"} <span class="muted small">ms</span></td>
          <td class="r">${s?.jitter != null ? auto(s.jitter) : "—"} <span class="muted small">ms</span></td>
          <td class="r">${s ? fmt(s.loss, 1) : "—"} <span class="muted small">%</span></td>
          <td class="r"><button class="btn sm icon ghost" data-del="${f.id}" aria-label="Supprimer ${esc(f.name)}" title="Supprimer">${icon("x")}</button></td></tr>`;
      }).join("")}</tbody>`;
  }

  view.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]"), del = e.target.closest("[data-del]");
    if (add) {
      cfg.flows.push(newFlow(add.dataset.add, cfg));
      sel = add.dataset.add; scene.select(sel);
      apply(); renderInsp(); renderFlows();
    }
    if (del) {
      cfg.flows = cfg.flows.filter((f) => f.id !== del.dataset.del);
      apply(); renderInsp(); renderFlows();
    }
  });

  function renderStatus() {
    const L = store.live, u = L.windows.length ? aggregate(L.windows.slice(-4)).utilization : null;
    $("#t-status").textContent = u == null ? `${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s` : `${fmt(cfg.network.bandwidth_mbps, 0)} Mbit/s · ${fmt(u * 100, 0)} %`;
  }

  let last = 0;
  offs.push(on("tick", (m) => {
    scene.update(m.state, store.live.windows.at(-1));
    const now = performance.now();
    if (now - last > 400) {
      last = now;
      renderStatus(); renderFlows();
      if (!$("#insp").contains(document.activeElement)) renderInsp();
    }
  }));
  offs.push(on("live-reset", () => scene.clearPackets()));
  offs.push(on("config", (c) => {
    if (own) { own = false; return; }
    cfg = clone(c); scene.setConfig(cfg); renderInsp(); renderFlows(); renderStatus();
  }));

  renderInsp(); renderFlows(); renderStatus();
  if (store.live.state) scene.update(store.live.state, store.live.windows.at(-1));
  return () => { offs.forEach((f) => f()); scene.destroy(); };
}
