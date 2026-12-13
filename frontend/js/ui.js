// Petits outils d'interface : format, statuts, icônes, explications, notifications.

export const CLASSES = ["voice", "video", "data"];
export const CLS = {
  voice: { label: "Voix", proto: "RTP · UDP · EF", color: "#2f6bff" },
  video: { label: "Vidéo", proto: "RTP · UDP · AF41", color: "#9b51e0" },
  data: { label: "Data", proto: "TCP · BE", protoUdp: "UDP · BE", color: "#e4578e" },
};
export const SCHED = { fifo: "Sans QoS", llq: "LLQ", priority: "Priorité stricte", wfq: "WFQ" };

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function fmt(v, d = 1) {
  if (v === null || v === undefined || Number.isNaN(+v)) return "—";
  return Number(v).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const auto = (v) => (v == null ? "—" : fmt(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2));
export const clock = (t) => { const s = Math.max(0, Math.floor(t || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const date = (iso) => { try { return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }); } catch { return iso; } };

// Statuts : ok / warn / crit / idle
export function status(th, cls, metric, v) {
  if (v == null || !th) return "idle";
  const [g, c] = th[cls][metric];
  return v <= g ? "ok" : v <= c ? "warn" : "crit";
}
export const worst = (l) => ["idle", "ok", "warn", "crit"][Math.max(0, ...l.map((s) => ["idle", "ok", "warn", "crit"].indexOf(s)))];
export const WORD = { ok: "Bon", warn: "Limite", crit: "Critique", idle: "—" };
export const healthState = (s) => (s == null ? "idle" : s >= 80 ? "ok" : s >= 55 ? "warn" : "crit");

const P = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10"/>',
  down: '<path d="M12 4v11m0 0 5-5m-5 5-5-5M5 20h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.5M4 4v4.5h4.5"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  compare: '<path d="M8 4v16M16 4v16M3 9h5M16 15h5"/>',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;

export function toast(msg, st = "ok", ms = 3600) {
  const z = document.getElementById("toasts");
  if (!z) return;
  const el = document.createElement("div");
  el.className = `toast s-${st === "critical" ? "crit" : st === "good" ? "ok" : st}`;
  el.innerHTML = `<span class="dot"></span><div>${msg}</div>`;
  z.appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(8px)"; setTimeout(() => el.remove(), 320); }, ms);
}

export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export function fill(r) { const min = +r.min || 0, max = +r.max || 100; r.style.setProperty("--p", `${((+r.value - min) / (max - min)) * 100}%`); }
export async function busy(btn, fn) { btn?.classList.add("loading"); try { return await fn(); } finally { btn?.classList.remove("loading"); } }

export function ring(score, st) {
  const r = 36, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, (score ?? 0) / 100));
  return `<div class="ring s-${st}" title="Score de santé sur 100"><svg width="84" height="84"><circle cx="42" cy="42" r="${r}" fill="none" style="stroke:var(--line)" stroke-width="7"/>
    <circle cx="42" cy="42" r="${r}" fill="none" style="stroke:var(--c)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c * v} ${c}"/></svg><b>${fmt(score, 0)}</b></div>`;
}

// ------------------------------------------------------------------ « ? » : une phrase, une formule
const EXPLAIN = {
  latency: ["Latence", "Temps entre l'envoi et la réception d'un paquet. Au-delà de 150 ms, une conversation devient pénible.", "attente en file + transmission + propagation"],
  jitter: ["Jitter", "Variation du délai d'un paquet à l'autre. Trop de jitter et la voix devient hachée.", "RFC 3550 : J ← J + (|D| − J) / 16"],
  bandwidth: ["Débit", "Données réellement reçues par seconde, comparées à la capacité du lien.", "bits reçus / durée"],
  loss: ["Pertes", "Paquets jamais arrivés : buffer du routeur plein ou lien défectueux.", "perdus / (reçus + perdus)"],
  qos: ["QoS", "Le routeur classe les paquets (DSCP) et sert la voix en premier. Elle ne crée pas de bande passante, elle décide qui passe.", "LLQ : voix prioritaire + partage pondéré"],
};
export const why = (k) => `<button type="button" class="why" data-why="${k}" aria-label="Qu'est-ce que ${EXPLAIN[k][0]} ?" aria-expanded="false">?</button>`;
let pop = null;
const closePop = () => { if (pop) { pop.el.remove(); pop.btn.setAttribute("aria-expanded", "false"); pop = null; } };
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-why]");
  if (!b) { if (pop && !e.target.closest(".popover")) closePop(); return; }
  e.preventDefault();
  const same = pop?.btn === b;
  closePop();
  if (same) return;
  const [t, d, f] = EXPLAIN[b.dataset.why];
  const el = document.createElement("div");
  el.className = "popover";
  el.innerHTML = `<b>${t}</b>${d}<div class="f">${f}</div>`;
  document.body.appendChild(el);
  const r = b.getBoundingClientRect();
  const left = Math.min(Math.max(8, r.left - 20), innerWidth - el.offsetWidth - 8);
  el.style.left = `${left}px`;
  el.style.top = `${r.bottom + 8}px`;
  el.style.setProperty("--origin", `${r.left - left + 8}px 0`);
  b.setAttribute("aria-expanded", "true");
  pop = { el, btn: b };
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
addEventListener("scroll", closePop, true);
