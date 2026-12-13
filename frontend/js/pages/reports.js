// Écran 3 — Rapports : historique des simulations, ouverture, relance, export PDF / CSV.

import { store, setResult } from "../store.js";
import { API } from "../api.js";
import { busy, date, esc, fmt, healthState, icon, toast } from "../ui.js";

const KIND = { simulation: "Simulation", live: "Session live", comparison: "Comparaison QoS", optimization: "Optimisation", sweep: "Balayage" };

export default function reports(view) {
  let alive = true;

  async function load() {
    view.innerHTML = `<div class="panel empty"><p class="muted">Chargement de l'historique…</p></div>`;
    let runs = [];
    try { runs = (await API.history()).runs; } catch (e) { if (alive) view.innerHTML = `<div class="panel empty"><h2>Historique indisponible</h2><p>${esc(e.message)}</p></div>`; return; }
    if (!alive) return;
    if (!runs.length) {
      view.innerHTML = `<div class="panel empty"><h2>Pas encore de rapport</h2><p>Chaque session terminée ou comparaison lancée apparaît ici, prête à télécharger en PDF ou CSV.</p><a class="btn primary lg" href="#/builder">Ouvrir le Scenario Builder</a></div>`;
      return;
    }
    view.innerHTML = `
      <div class="stack">
        <div class="row spread"><h1>Rapports</h1>
          <div class="row"><span class="muted small">${runs.length} enregistrement${runs.length > 1 ? "s" : ""}${store.backend.pdf ? "" : " · PDF indisponible (ReportLab absent)"}</span>
          ${store.lastResult ? `<a class="btn" href="#/analysis">Dernière analyse ${icon("arrow")}</a>` : ""}</div></div>
        <div class="panel reports">
          <div class="r-row head"><span>Simulation</span><span>Date</span><span>Score</span><span></span></div>
          ${runs.map((r) => {
            const st = healthState(r.health);
            return `<div class="r-row" data-id="${r.id}">
              <div class="r-name"><b>${esc(r.name)}</b><span>${KIND[r.kind] || r.kind} · ${esc((r.scheduler || "").toUpperCase())}</span></div>
              <span class="ink2 small">${date(r.created)}</span>
              <span class="row" style="gap:8px"><span class="dot s-${st}"></span><b>${r.health == null ? "—" : fmt(r.health, 0)}</b></span>
              <div class="r-actions">
                ${r.kind === "sweep" ? "" : `<button class="btn sm" data-a="open">Ouvrir</button>`}
                ${store.backend.pdf ? `<a class="btn sm" href="${API.reportUrl(r.id, "pdf")}" download>${icon("down")}PDF</a>` : ""}
                <a class="btn sm" href="${API.reportUrl(r.id, "csv")}" download>${icon("down")}CSV</a>
                <button class="btn sm icon ghost" data-a="del" aria-label="Supprimer ${esc(r.name)}" title="Supprimer">${icon("trash")}</button>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>`;
  }

  view.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    const id = b.closest("[data-id]").dataset.id;
    if (b.dataset.a === "del") {
      busy(b, async () => {
        try { await API.historyDelete(id); b.closest(".r-row").remove(); toast("Rapport supprimé."); if (!view.querySelector(".r-row[data-id]")) load(); }
        catch (err) { toast(err.message, "crit"); }
      });
    }
    if (b.dataset.a === "open") busy(b, () => open(id));
  });

  async function open(id) {
    try {
      const item = await API.historyGet(id), p = item.payload;
      let res, cmp = null;
      if (p.runs) {
        const last = p.runs.at(-1);
        res = { config: last.config, summary: last.summary, timeline: last.timeline, advisor: p.advisor_after || p.advisor };
        cmp = { ...p, history_id: id, forConfig: last.config };
      } else if (p.after) {
        res = { config: p.after.config, summary: p.after.summary, timeline: p.after.timeline, advisor: p.after.advisor };
      } else {
        res = { config: p.config, summary: p.summary, timeline: p.timeline, advisor: p.advisor };
      }
      res.history_id = id;
      res.source = "history";
      setResult(res);
      store.lastCompare = cmp;
      location.hash = "#/analysis";
    } catch (err) { toast(err.message, "crit"); }
  }

  load();
  return () => { alive = false; };
}
