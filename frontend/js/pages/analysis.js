// Écran 2 — Résultats : verdict, mesures par classe, comparaison sans / avec QoS, téléchargements.

import { store, setResult } from "../store.js";
import { API } from "../api.js";
import { CLASSES, CLS, WORD, auto, busy, esc, fmt, healthState, icon, ring, status, toast, why } from "../ui.js";
import { LineChart, BarChart } from "../charts.js";

const SCHED_NAME = { fifo: "Sans QoS (FIFO)", llq: "Avec QoS (LLQ)", priority: "Avec QoS (PQ)", wfq: "Avec QoS (WFQ)" };

export default function results(view) {
  let tab = store.lastCompare && store.lastCompare.forConfig === store.lastResult?.config ? "vs" : "measures";
  let metric = "latency";
  const charts = [];
  const kill = () => { charts.splice(0).forEach((c) => c.destroy()); };

  function render() {
    kill();
    const R = store.lastResult;
    if (!R) return renderEmpty();
    const s = R.summary, st = healthState(s.health.score);
    view.innerHTML = `
      <div class="stack">
        <a class="back" href="#/reports">← Rapports</a>
        <div class="panel pad res-head">
          <div class="score">
            ${ring(s.health.score, st)}
            <div>
              <h1>${esc(R.config.name || "Simulation")}</h1>
              <p class="ink2" style="margin:4px 0 0"><span class="verdict s-${st}">${esc(s.health.label)}</span> · ${esc(SCHED_NAME[s.scheduler] || s.scheduler)} · ${fmt(s.elapsed, 0)} s simulées</p>
            </div>
          </div>
          <div class="row">
            <div class="seg" id="tab">
              <button type="button" data-t="measures" class="${tab === "measures" ? "on" : ""}">Mesures</button>
              <button type="button" data-t="vs" class="${tab === "vs" ? "on" : ""}">Sans / avec QoS</button>
            </div>
            ${downloads(R.history_id)}
          </div>
        </div>
        <div id="body"></div>
      </div>`;
    view.querySelector("#tab").addEventListener("click", (e) => {
      const b = e.target.closest("[data-t]");
      if (!b || b.dataset.t === tab) return;
      tab = b.dataset.t;
      view.querySelectorAll("#tab button").forEach((x) => x.classList.toggle("on", x === b));
      renderBody();
    });
    renderBody();
  }

  function downloads(id) {
    if (!id) return "";
    return `<a class="btn" href="${API.reportUrl(id, "pdf")}" download>${icon("down")}PDF</a>
      <a class="btn" href="${API.reportUrl(id, "csv")}" download>${icon("down")}CSV</a>`;
  }

  function renderBody() {
    kill();
    const body = view.querySelector("#body");
    if (tab === "measures") measures(body); else versus(body);
  }

  // ---------------------------------------------------------------- mesures
  function measures(body) {
    const R = store.lastResult, s = R.summary, th = s.thresholds;
    const active = CLASSES.filter((c) => s.classes[c]?.sent);
    const cell = (c, m, v, unit, d = 1) => {
      const stt = m ? status(th, c, m, v) : "idle";
      return `<td class="r cell-v">${v == null ? "—" : `${fmt(v, d)} <span class="muted small">${unit}</span>`}${m ? `<span class="dot s-${stt}" title="${WORD[stt]}"></span>` : ""}</td>`;
    };
    const lb = s.latency_breakdown || {};
    const maxLat = Math.max(1, ...active.map((c) => { const b = lb[c] || {}; return (b.queueing || 0) + (b.transmission || 0) + (b.propagation || 0); }));
    const recs = (R.advisor?.recommendations || []).filter((r) => r.applicable !== false).slice(0, 3);

    body.innerHTML = `
      <div class="res-grid">
        <div class="stack">
          <div class="panel">
            <table class="t">
              <thead><tr><th>Classe</th><th class="r">Latence ${why("latency")}</th><th class="r">Jitter ${why("jitter")}</th><th class="r">Pertes ${why("loss")}</th><th class="r">Débit ${why("bandwidth")}</th></tr></thead>
              <tbody>${active.map((c) => {
                const g = s.classes[c];
                return `<tr><td class="cls"><span class="dot c-${c}" style="margin-right:8px"></span>${CLS[c].label}</td>
                  ${cell(c, "latency", g.latency, "ms")}${cell(c, "jitter", g.jitter, "ms")}${cell(c, "loss", g.loss, "%")}${cell(c, null, g.throughput, "Mbit/s", 2)}</tr>`;
              }).join("")}</tbody>
            </table>
          </div>
          <div class="panel pad">
            <div class="chart-head">
              <div class="seg" id="mseg">${[["latency", "Latence"], ["jitter", "Jitter"], ["throughput", "Débit"], ["loss", "Pertes"]].map(([k, l]) =>
                `<button type="button" data-m="${k}" class="${k === metric ? "on" : ""}">${l}</button>`).join("")}</div>
              <div class="legend">${active.map((c) => `<span class="c-${c}"><i></i>${CLS[c].label}</span>`).join("")}</div>
            </div>
            <div id="tl"></div>
          </div>
        </div>
        <div class="stack">
          <div class="panel pad">
            <h2>D'où vient la latence</h2>
            <div class="why-bars" style="margin-top:16px">${active.map((c) => {
              const b = lb[c] || {}, tot = (b.queueing || 0) + (b.transmission || 0) + (b.propagation || 0);
              const w = (v) => ((v || 0) / maxLat) * 100;
              return `<div class="wb-row"><span>${CLS[c].label}</span>
                <div class="wb-bar"><span style="width:${w(b.queueing)}%;background:var(--crit)"></span><span style="width:${w(b.transmission)}%;background:var(--warn)"></span><span style="width:${w(b.propagation)}%;background:var(--muted)"></span></div>
                <span class="r">${fmt(tot, 0)} ms</span></div>`;
            }).join("")}</div>
            <div class="key"><span><i style="background:var(--crit)"></i>Attente en file</span><span><i style="background:var(--warn)"></i>Transmission</span><span><i style="background:var(--muted)"></i>Propagation</span></div>
          </div>
          ${s.voice_quality ? `<div class="panel pad row spread"><div><h2>Qualité des appels</h2><span class="small muted">MOS estimé (E-model), objectif ≥ 4</span></div>
            <div style="text-align:right"><b style="font-size:30px;letter-spacing:-.6px">${fmt(s.voice_quality.mos, 2)}</b><div class="small verdict s-${s.voice_quality.mos >= 4 ? "ok" : s.voice_quality.mos >= 3.6 ? "warn" : "crit"}">${esc(s.voice_quality.label)}</div></div></div>` : ""}
          ${recs.length ? `<div class="panel pad"><h2>Que faire</h2><div class="recs" style="margin-top:14px">${recs.map((r) =>
            `<div class="rec"><div><b>${esc(r.title)}</b><span>${esc(r.impact || "")}</span></div></div>`).join("")}</div></div>` : ""}
        </div>
      </div>`;

    const draw = () => {
      kill();
      const tl = R.timeline || [];
      const unit = { latency: "ms", jitter: "ms", throughput: "Mbit/s", loss: "%" }[metric];
      const thr = metric === "throughput" ? [{ y: s.network.capacity_mbps, label: "capacité" }] : metric === "latency" ? [{ y: th.voice.latency[0], label: "seuil voix" }]
        : metric === "jitter" ? [{ y: th.voice.jitter[0], label: "seuil voix" }] : [{ y: th.voice.loss[0], label: "seuil voix" }];
      const ch = new LineChart(body.querySelector("#tl"), { height: 240, unit, thresholds: thr });
      ch.set({ x: tl.map((w) => w.t), series: active.map((c) => ({ name: CLS[c].label, color: `var(--${c})`,
        values: tl.map((w) => { const v = w.classes[c]; return metric === "loss" || metric === "throughput" || v.recv ? v[metric] : null; }) })) });
      charts.push(ch);
    };
    body.querySelector("#mseg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-m]");
      if (!b) return;
      metric = b.dataset.m;
      body.querySelectorAll("#mseg button").forEach((x) => x.classList.toggle("on", x === b));
      draw();
    });
    draw();
  }

  // ---------------------------------------------------------------- sans / avec QoS
  function versus(body) {
    const R = store.lastResult, C = store.lastCompare && store.lastCompare.forConfig === R.config ? store.lastCompare : null;
    if (!C) {
      body.innerHTML = `<div class="panel empty">
        <h2>Comparer le même trafic sans puis avec QoS</h2>
        <p>Deux simulations identiques, seule la politique du routeur change.</p>
        <button class="btn primary lg" id="cmp">${icon("compare")}Lancer la comparaison</button></div>`;
      body.querySelector("#cmp").addEventListener("click", (e) => busy(e.currentTarget, runCompare));
      return;
    }
    const [A, B] = C.runs, imp = C.improvement;
    const sideNums = (sm) => {
      const v = sm.classes.voice, th = sm.thresholds;
      const n = (val, unit, st, lbl) => `<div class="num"><b>${val}<span class="small muted"> ${unit}</span></b><span><span class="dot s-${st}"></span> ${lbl}</span></div>`;
      return v?.sent ? n(auto(v.latency), "ms", status(th, "voice", "latency", v.latency), "latence voix")
        + n(fmt(v.loss, 1), "%", status(th, "voice", "loss", v.loss), "pertes voix")
        + n(sm.voice_quality ? fmt(sm.voice_quality.mos, 2) : "—", "", sm.voice_quality ? (sm.voice_quality.mos >= 4 ? "ok" : sm.voice_quality.mos >= 3.6 ? "warn" : "crit") : "idle", "MOS")
        : n(fmt(sm.health.score, 0), "/100", healthState(sm.health.score), "score");
    };
    const gain = (k) => {
      const x = imp.voice?.[k];
      if (!x || x.improvement == null) return "";
      return `<span class="gain ${x.improvement < 0 ? "bad" : ""}">${x.improvement >= 0 ? "−" : "+"}${fmt(Math.abs(x.improvement), 0)} %</span>`;
    };
    const active = CLASSES.filter((c) => A.summary.classes[c]?.sent);
    body.innerHTML = `
      <div class="stack">
        <div class="panel vs">
          <div><div class="side"><span class="dot s-${healthState(A.summary.health.score)}"></span>${esc(SCHED_NAME[A.scheduler] || A.label)} · ${fmt(A.summary.health.score, 0)}/100</div><div class="nums">${sideNums(A.summary)}</div></div>
          <div><div class="side"><span class="dot s-${healthState(B.summary.health.score)}"></span>${esc(SCHED_NAME[B.scheduler] || B.label)} · ${fmt(B.summary.health.score, 0)}/100</div><div class="nums">${sideNums(B.summary)}</div>
            <div class="row" style="margin-top:12px;gap:14px">${imp.voice ? `<span class="small muted">Latence voix ${gain("latency")}</span><span class="small muted">Jitter voix ${gain("jitter")}</span>` : ""}</div></div>
        </div>
        <div class="res-grid">
          <div class="panel pad">
            <div class="chart-head"><div class="seg" id="vseg">
              <button type="button" data-m="latency" class="on">Latence</button><button type="button" data-m="loss">Pertes</button><button type="button" data-m="throughput">Débit</button></div>
              <div class="legend"><span style="--c:var(--line-2)"><i></i>Sans QoS</span><span style="--c:var(--ink)"><i></i>Avec QoS</span></div></div>
            <div id="bars"></div>
          </div>
          <div class="panel pad">
            <h2>À retenir</h2>
            <div class="recs" style="margin-top:14px">${takeaways(A.summary, B.summary).map((t) => `<div class="rec"><div><b>${t[0]}</b><span>${t[1]}</span></div></div>`).join("")}</div>
            ${C.history_id ? `<div class="row" style="margin-top:18px"><span class="small muted" style="flex:1">Rapport de comparaison</span>${downloads(C.history_id)}</div>` : ""}
          </div>
        </div>
      </div>`;
    const bars = (m) => {
      kill();
      const unit = { latency: "ms", loss: "%", throughput: "Mbit/s" }[m];
      const ch = new BarChart(body.querySelector("#bars"), { height: 240, unit, digits: m === "throughput" ? 2 : 1 });
      ch.set({ categories: active.map((c) => CLS[c].label), series: [
        { name: "Sans QoS", color: "var(--line-2)", values: active.map((c) => A.summary.classes[c][m] ?? 0) },
        { name: "Avec QoS", color: "var(--ink)", values: active.map((c) => B.summary.classes[c][m] ?? 0) }] });
      charts.push(ch);
    };
    body.querySelector("#vseg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-m]");
      if (!b) return;
      body.querySelectorAll("#vseg button").forEach((x) => x.classList.toggle("on", x === b));
      bars(b.dataset.m);
    });
    bars("latency");
  }

  function takeaways(a, b) {
    const out = [], va = a.classes.voice, vb = b.classes.voice;
    if (va?.sent) out.push(["La voix passe en premier", `Latence ${fmt(va.latency, 0)} → ${fmt(vb.latency, 0)} ms, pertes ${fmt(va.loss, 1)} → ${fmt(vb.loss, 1)} %.`]);
    const da = a.classes.data, db = b.classes.data;
    if (da?.sent && db.loss > da.loss) out.push(["La data paie la différence", `Ses pertes passent de ${fmt(da.loss, 1)} à ${fmt(db.loss, 1)} % : la QoS répartit la pénurie, elle ne l'efface pas.`]);
    if (a.offered.utilization > 1) out.push(["Le lien reste trop petit", `Trafic offert ${fmt(a.offered.total_mbps, 1)} Mbit/s pour ${fmt(a.offered.capacity_mbps, 0)} Mbit/s. Seule plus de bande passante supprime la congestion.`]);
    else out.push(["Le lien a de la marge", "La QoS sert surtout à garder la voix stable lors des rafales."]);
    return out.slice(0, 3);
  }

  async function runCompare() {
    const R = store.lastResult;
    try {
      const r = await API.compare(R.config, ["fifo", R.config.qos?.enabled && R.config.qos.scheduler !== "fifo" ? R.config.qos.scheduler : "llq"]);
      store.lastCompare = { ...r, forConfig: R.config };
      renderBody();
    } catch (e) { toast(e.message, "crit"); }
  }

  // ---------------------------------------------------------------- vide
  function renderEmpty() {
    view.innerHTML = `<div class="panel empty">
      <h2>Aucun résultat pour l'instant</h2>
      <p>Terminez une session en direct, ou lancez une simulation rapide du scénario courant (${esc(store.config?.name || "")}).</p>
      <div class="row" style="justify-content:center"><button class="btn primary lg" id="quick">${icon("play")}Simulation rapide</button><a class="btn lg" href="#/builder">Ouvrir le Scenario Builder</a></div></div>`;
    view.querySelector("#quick").addEventListener("click", (e) => busy(e.currentTarget, async () => {
      try {
        const r = await API.simulate(store.config);
        setResult({ config: r.config, summary: r.summary, timeline: r.timeline, advisor: r.advisor, history_id: r.history_id, source: "batch" });
        render();
      } catch (err) { toast(err.message, "crit"); }
    }));
  }

  render();
  return kill;
}
