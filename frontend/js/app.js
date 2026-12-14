// Point d'entrée : 4 interfaces (Dashboard, Topologie, Scenario Builder, Rapports), barre de contrôle temps réel,
// thème clair/sombre, logo vivant (l'aiguille suit la santé du réseau), connexion.

import { boot, clone, live, liveSpeed, liveStart, livePause, liveResume, liveStop, on, setConfig, store } from "./store.js";
import { API } from "./api.js";
import { CLASSES, CLS, busy, clock, esc, healthState, icon } from "./ui.js";
import { aggregate, healthScore } from "./metrics.js";
import { NetScene } from "./scene3d.js";
import { logoMark, pulseLogo, setLogoHealth } from "./logo.js";
import dashboard from "./pages/dashboard.js";
import topology from "./pages/topology.js";
import builder from "./pages/builder.js";
import reports from "./pages/reports.js";
import analysis from "./pages/analysis.js";

const PAGES = [
  { id: "dashboard", label: "Dashboard", page: dashboard },
  { id: "topology", label: "Topologie", page: topology },
  { id: "builder", label: '<span class="long">Scenario </span>Builder', page: builder },
  { id: "reports", label: "Rapports", page: reports },
];
const HIDDEN = { analysis: { tab: "reports", label: "Analyse", page: analysis } };

const $ = (id) => document.getElementById(id);
let cleanup = null;

// Chaque écran reçoit un conteneur neuf : les écouteurs posés par l'écran précédent disparaissent avec l'ancien.
function freshView() {
  const old = $("view"), view = old.cloneNode(false);
  old.replaceWith(view);
  return view;
}

$("brand-mark").innerHTML = logoMark({ size: 38 });
setLogoHealth(null);

function route() {
  if (document.body.classList.contains("signed-out")) return;
  const id = location.hash.replace(/^#\/?/, "").split("?")[0] || "dashboard";
  const entry = PAGES.find((p) => p.id === id) || (HIDDEN[id] && { id, ...HIDDEN[id] }) || PAGES[0];
  const tab = entry.tab || entry.id;
  $("tabs").innerHTML = PAGES.map((p) =>
    `<a href="#/${p.id}"${p.id === tab ? ' aria-current="page"' : ""}>${p.label}</a>`).join("");
  document.title = `${entry.label.replace(/<[^>]+>/g, "")} · QoS Lab`;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
  const view = freshView();
  scrollTo(0, 0);
  try {
    cleanup = entry.page(view) || null;
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="panel empty"><h2>Cet écran n'a pas pu s'afficher</h2><p>${esc(e.message)}</p></div>`;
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

// ------------------------------------------------------------------ barre de contrôle temps réel
const QOS = [["fifo", "Sans QoS"], ["priority", "PQ"], ["wfq", "WFQ"], ["llq", "LLQ"]];

function renderRunbar() {
  if (!store.config) return;
  const L = store.live, cfg = store.config, sched = cfg.qos?.enabled ? cfg.qos.scheduler || "llq" : "fifo";
  const st = L.status === "running" ? "s-ok" : L.status === "paused" ? "s-warn" : "s-idle";
  const word = { idle: "Prêt", connecting: "Connexion…", running: "En cours", paused: "En pause" }[L.status];
  $("rb-left").innerHTML = `<span class="dot ${st} ${L.status === "running" ? "live" : ""}"></span>
    <span class="rb-word">${word}</span>${L.status === "idle" ? "" : `<span class="rb-clock" id="rb-clock">${clock(L.t)}</span>`}
    <a class="rb-scn" href="#/builder" title="Modifier le scénario">${esc(cfg.name || "Scénario")}</a>`;
  $("rb-qos").innerHTML = QOS.map(([k, l]) => `<button type="button" data-q="${k}" class="${k === sched ? "on" : ""}">${l}</button>`).join("");
  const speed = `<div class="seg rb-speed" aria-label="Vitesse">${[1, 2, 4].map((s) => `<button type="button" data-s="${s}" class="${L.speed === s ? "on" : ""}">×${s}</button>`).join("")}</div>`;
  $("rb-act").innerHTML = speed + (L.status === "idle"
    ? `<button class="btn primary" data-a="start">${icon("play")}Démarrer</button>`
    : L.status === "connecting" ? `<button class="btn primary loading" disabled>Connexion</button>`
      : `${L.status === "running" ? `<button class="btn" data-a="pause">${icon("pause")}Pause</button>` : `<button class="btn primary" data-a="resume">${icon("play")}Reprendre</button>`}
         <button class="btn danger" data-a="stop">${icon("stop")}Arrêter</button>`);
}

$("runbar").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.q) {
    const cfg = clone(store.config);
    cfg.qos.enabled = b.dataset.q !== "fifo";
    if (cfg.qos.enabled) cfg.qos.scheduler = b.dataset.q;
    setConfig(cfg);
    renderRunbar();
  }
  if (b.dataset.s) { liveSpeed(+b.dataset.s); renderRunbar(); }
  if (b.dataset.a === "start") liveStart(store.config);
  if (b.dataset.a === "pause") livePause();
  if (b.dataset.a === "resume") liveResume();
  if (b.dataset.a === "stop") liveStop();
});

on("live-status", renderRunbar);
on("config", renderRunbar);
on("live-summary", () => { setLogoHealth(null); pulseLogo({}); });
on("tick", () => {
  const L = store.live;
  const c = $("rb-clock");
  if (c) c.textContent = clock(L.t);
  const recent = L.windows.slice(-8);
  if (recent.length) {
    const agg = aggregate(recent);
    setLogoHealth(healthScore(agg, store.meta.thresholds));
    const last = L.windows.at(-1);
    pulseLogo(Object.fromEntries(CLASSES.map((k) => [k, last.classes[k].recv > 0])));
  }
  if (store.config?.duration && L.t >= store.config.duration && L.status === "running") liveStop();
});

// ------------------------------------------------------------------ connexion
const LOGO = `<div class="login-brand">
  <img class="logo-raster" src="img/qoslab-logo.webp" alt="QoS Lab — Quality of Service Lab" width="820" height="513">
  <div class="logo-vector">${logoMark({ size: 120, chips: true })}
    <div class="login-name">QoS <b>Lab</b></div>
    <div class="login-tag">Quality of Service Lab</div></div>
</div>`;

// Réseau de démonstration animé derrière le formulaire : flux continus, files qui respirent, quelques pertes data.
function demoNetwork(canvas) {
  const scene = new NetScene(canvas);
  scene.setConfig({ qos: { enabled: true }, flows: CLASSES.map((type) => ({ type, enabled: true })) });
  const rate = { voice: 9, video: 6, data: 7 }, sent = { voice: 0, video: 0, data: 0 }, drops = { voice: 0, video: 0, data: 0 };
  let t = 0, lost = 0;
  const tick = () => {
    t += 0.25;
    for (const c of CLASSES) sent[c] += rate[c] + Math.round(Math.random() * 3);
    if (Math.sin(t * 0.7) > 0.55 && Math.random() < 0.5) { drops.data += 1; lost += 1; }
    const wave = (k, ph) => Math.round(k * (0.7 + 0.3 * Math.sin(t * 0.8 + ph)));
    scene.update({
      scheduler: "llq", queue: { voice: wave(6, 0), video: wave(34, 2), data: wave(54, 4) }, queue_limits: { total: 60 },
      drops: { buffer: lost, link: 0, policer: 0 },
      flows: CLASSES.map((type) => ({ type, sent: sent[type], drops: drops[type] })),
    }, { utilization: 0.82 + 0.12 * Math.sin(t * 0.5) });
  };
  tick();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const timer = reduce ? null : setInterval(tick, 250);
  return () => { clearInterval(timer); scene.destroy(); };
}

function showLogin(configured = true) {
  if (cleanup) { try { cleanup(); } catch { /* écran déjà détruit */ } cleanup = null; }
  live.stopSilently();
  document.body.classList.add("signed-out");
  document.title = "Connexion · QoS Lab";
  freshView();
  let remembered = "";
  try { remembered = localStorage.getItem("qoslab.email") || ""; } catch { /* stockage indisponible */ }
  $("view").innerHTML = `
    <div class="login">
      <section class="panel login-form">
        <div class="login-inner">
          ${LOGO}
          <h1>Connexion</h1>
          <p class="login-sub">Retrouvez vos scénarios et vos rapports.</p>
          <form id="login-form" novalidate>
            <div class="field"><label for="email">Adresse e-mail</label>
              <input class="input" id="email" name="email" type="email" autocomplete="username" required placeholder="nom@exemple.com" value="${esc(remembered)}"></div>
            <div class="field">
              <label for="password">Mot de passe</label>
              <div class="pw"><input class="input" id="password" name="password" type="password" autocomplete="current-password" required>
                <button type="button" id="pw-toggle" aria-pressed="false">Afficher</button></div>
              <p class="caps hide" id="caps">Majuscules verrouillées</p>
            </div>
            <p class="form-error" id="login-error" role="alert"></p>
            <button class="btn primary lg block" type="submit">Se connecter</button>
          </form>
          ${configured ? "" : `<p class="login-note">Aucun mot de passe défini. Dans le terminal : <code>python run.py --set-password</code></p>`}
        </div>
        <p class="login-foot">Projet 4 · ISI Tunis</p>
      </section>
      <section class="panel login-visual" aria-hidden="true">
        <canvas class="scene" id="login-scene"></canvas>
        <div class="lv-caption">
          <h2>Voix, vidéo et data sur un même lien.</h2>
          <p>Provoquez la congestion, activez la QoS, mesurez la différence.</p>
        </div>
        <div class="scene-legend">${CLASSES.map((c) => `<span><i class="dot c-${c}"></i>${CLS[c].label}</span>`).join("")}<span><i class="dot s-crit"></i>Perdu</span></div>
      </section>
    </div>`;
  cleanup = demoNetwork($("login-scene"));

  const form = $("login-form"), err = $("login-error"), email = $("email"), pw = $("password"), caps = $("caps");
  (remembered ? pw : email).focus();
  $("pw-toggle").addEventListener("click", (e) => {
    const show = pw.type === "password";
    pw.type = show ? "text" : "password";
    e.currentTarget.textContent = show ? "Masquer" : "Afficher";
    e.currentTarget.setAttribute("aria-pressed", String(show));
    pw.focus();
  });
  const capsCheck = (e) => caps.classList.toggle("hide", !e.getModifierState?.("CapsLock"));
  pw.addEventListener("keydown", capsCheck);
  pw.addEventListener("keyup", capsCheck);
  pw.addEventListener("blur", () => caps.classList.add("hide"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    err.textContent = "";
    [email, pw].forEach((i) => i.removeAttribute("aria-invalid"));
    if (!email.value.trim() || !pw.value) {
      err.textContent = "Saisissez votre adresse e-mail et votre mot de passe.";
      const bad = !email.value.trim() ? email : pw;
      bad.setAttribute("aria-invalid", "true");
      bad.focus();
      return;
    }
    busy(form.querySelector("[type=submit]"), async () => {
      try {
        const me = await API.login(email.value.trim(), pw.value);
        try { localStorage.setItem("qoslab.email", me.email); } catch { /* stockage indisponible */ }
        $("logout").title = `Se déconnecter (${me.email})`;
        startApp();
      } catch (ex) {
        err.textContent = ex.message;
        pw.value = "";
        pw.setAttribute("aria-invalid", "true");
        pw.focus();
      }
    });
  });
}

addEventListener("auth-required", () => { if (!document.body.classList.contains("signed-out")) showLogin(); });

$("logout").innerHTML = icon("logout");
$("logout").addEventListener("click", async () => {
  try { await API.logout(); } catch { /* déjà déconnecté */ }
  showLogin();
});

// ------------------------------------------------------------------ démarrage
let booted = false;

async function startApp() {
  document.body.classList.remove("signed-out");
  if (!booted) {
    try {
      await boot();
    } catch (e) {
      if (e.status === 401) return showLogin();
      $("tabs").innerHTML = "";
      $("view").innerHTML = `<div class="panel empty">
        <h2>Le simulateur ne répond pas</h2>
        <p>Lancez le serveur avec <b>python run.py</b>, puis rechargez cette page.</p>
        <button class="btn primary" onclick="location.reload()">Recharger</button></div>`;
      return;
    }
    booted = true;
    addEventListener("hashchange", route);
  }
  renderRunbar();
  route();
}

async function start() {
  setThemeIcon();
  try {
    const me = await API.me();
    $("logout").title = `Se déconnecter (${esc(me.email)})`;
    $("logout").classList.remove("hide");
    startApp();
  } catch (e) {
    if (e.status === 401) {
      $("logout").classList.remove("hide");
      return showLogin(e.data?.configured !== false);
    }
    $("view").innerHTML = `<div class="panel empty">
      <h2>Le simulateur ne répond pas</h2>
      <p>Lancez le serveur avec <b>python run.py</b>, puis rechargez cette page.</p>
      <button class="btn primary" onclick="location.reload()">Recharger</button></div>`;
  }
}
start();
