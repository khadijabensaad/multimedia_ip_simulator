// Point d'entrée : trois écrans (Laboratoire, Résultats, Rapports), thème clair/sombre, pastille d'exécution.

import { boot, on, store } from "./store.js";
import { clock, icon } from "./ui.js";
import lab from "./pages/lab.js";
import results from "./pages/results.js";
import reports from "./pages/reports.js";

const PAGES = [
  { id: "lab", label: "Laboratoire", page: lab },
  { id: "results", label: "Résultats", page: results },
  { id: "reports", label: "Rapports", page: reports },
];

const $ = (id) => document.getElementById(id);
let cleanup = null;

function route() {
  const id = location.hash.replace(/^#\/?/, "").split("?")[0] || "lab";
  const entry = PAGES.find((p) => p.id === id) || PAGES[0];
  $("tabs").innerHTML = PAGES.map((p) =>
    `<a href="#/${p.id}"${p.id === entry.id ? ' aria-current="page"' : ""}>${p.label}</a>`).join("");
  document.title = `${entry.label} · QoS Lab`;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
  const view = $("view");
  view.innerHTML = "";
  scrollTo(0, 0);
  try {
    cleanup = entry.page(view) || null;
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="panel empty"><h2>Cet écran n'a pas pu s'afficher</h2><p>${e.message}</p></div>`;
  }
}

// ------------------------------------------------------------------ thème
function setThemeIcon() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  $("theme").setAttribute("aria-label", dark ? "Passer en thème clair" : "Passer en thème sombre");
}
$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("qoslab.theme", next); } catch { /* stockage indisponible */ }
  setThemeIcon();
  dispatchEvent(new Event("themechange"));
});

// ------------------------------------------------------------------ pastille d'exécution
function runPill() {
  const L = store.live, el = $("run-pill");
  if (L.status === "idle") { el.innerHTML = ""; return; }
  const st = L.status === "running" ? "s-ok" : L.status === "paused" ? "s-warn" : "s-idle";
  const word = L.status === "running" ? "En cours" : L.status === "paused" ? "En pause" : "Connexion…";
  el.innerHTML = `<a href="#/lab" class="row" style="gap:8px;text-decoration:none"><span class="dot ${st} ${L.status === "running" ? "live" : ""}"></span><span class="rp-text">${word}</span> ${clock(L.t)}</a>`;
}
on("live-status", runPill);
on("tick", runPill);

// ------------------------------------------------------------------ démarrage
async function start() {
  setThemeIcon();
  try {
    await boot();
  } catch {
    $("tabs").innerHTML = "";
    $("view").innerHTML = `<div class="panel empty">
      <h2>Le simulateur ne répond pas</h2>
      <p>Lancez le serveur avec <b>python run.py</b>, puis rechargez cette page.</p>
      <button class="btn primary" onclick="location.reload()">Recharger</button></div>`;
    return;
  }
  addEventListener("hashchange", route);
  route();
}
start();
