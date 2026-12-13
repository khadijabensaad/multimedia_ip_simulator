// Logo QoS Lab vectoriel et vivant : l'aiguille du cadran suit le score de santé du réseau en temps réel,
// les trois pastilles (voix, vidéo, data) s'allument quand leurs paquets circulent.

const SEG = ["#22c3ee", "#22c55e", "#84cc16", "#facc15", "#f59e0b", "#f97316", "#ef4444"];
const A0 = -125, A1 = 125; // angles du cadran (0° = vers le haut)

const rad = (d) => ((d - 90) * Math.PI) / 180;
const pt = (cx, cy, r, d) => [cx + r * Math.cos(rad(d)), cy + r * Math.sin(rad(d))];

function arc(cx, cy, r, a, b) {
  const [x0, y0] = pt(cx, cy, r, a), [x1, y1] = pt(cx, cy, r, b);
  return `M${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}

let uid = 0;
export function logoMark({ size = 36, chips = false } = {}) {
  const id = `lg${uid++}`, cx = 32, cy = 34, step = (A1 - A0) / SEG.length;
  const segs = SEG.map((c, i) => `<path d="${arc(cx, cy, 27, A0 + i * step + 2, A0 + (i + 1) * step - 2)}" stroke="${c}" stroke-width="5.5" fill="none" stroke-linecap="round"/>`).join("");
  const w = chips ? 104 : 64;
  const chip = (x, y, col, glyph, cls) => `<g class="logo-chip" data-c="${cls}">
      <rect x="${x}" y="${y}" width="15" height="15" rx="4" fill="${col}"/>${glyph(x, y)}</g>`;
  const mic = (x, y) => `<rect x="${x + 6}" y="${y + 3}" width="3" height="6" rx="1.5" fill="#fff"/><path d="M${x + 4.5} ${y + 8}a3 3 0 0 0 6 0M${x + 7.5} ${y + 11}v1.6" stroke="#fff" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
  const play = (x, y) => `<path d="M${x + 6} ${y + 4.2}v6.6l5.4-3.3z" fill="#fff"/>`;
  const db = (x, y) => `<ellipse cx="${x + 7.5}" cy="${y + 4.8}" rx="3.6" ry="1.5" fill="#fff"/><path d="M${x + 3.9} ${y + 5}v5.2c0 .8 1.6 1.5 3.6 1.5s3.6-.7 3.6-1.5V5" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M${x + 3.9} ${y + 7.7}c0 .8 1.6 1.5 3.6 1.5s3.6-.7 3.6-1.5" fill="none" stroke="#fff" stroke-width="1.1"/>`;
  return `<svg class="logo-mark" width="${(size * w) / 64}" height="${size}" viewBox="0 0 ${w} 64" aria-hidden="true">
    <defs>
      <radialGradient id="${id}g" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#60a5fa"/><stop offset=".55" stop-color="#1d4ed8"/><stop offset="1" stop-color="#0b1f5c"/></radialGradient>
      <linearGradient id="${id}n" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#cbd5e1"/><stop offset="1" stop-color="#fff"/></linearGradient>
    </defs>
    ${segs}
    <circle cx="${cx}" cy="${cy}" r="18" fill="url(#${id}g)"/>
    <g fill="none" stroke="#bfdbfe" stroke-opacity=".45" stroke-width=".9">
      <ellipse cx="${cx}" cy="${cy}" rx="8" ry="18"/><path d="M${cx - 18} ${cy}h36M${cx - 15.5} ${cy - 9}h31M${cx - 15.5} ${cy + 9}h31"/>
    </g>
    <g class="logo-needle" style="transform-origin:${cx}px ${cy}px">
      <path d="M${cx - 1.6} ${cy}L${cx} ${cy - 25}L${cx + 1.6} ${cy}z" fill="url(#${id}n)"/>
      <circle cx="${cx}" cy="${cy}" r="3.4" fill="#e2e8f0" stroke="#1e3a8a" stroke-width="1.2"/>
    </g>
    ${chips ? `<path d="M50 22C62 14 72 16 80 22M80 22C88 27 94 26 98 22" stroke="#60a5fa" stroke-opacity=".5" fill="none" stroke-width="1"/>
      ${chip(56, 24, "#2f6bff", mic, "voice")}${chip(73, 30, "#9b51e0", play, "video")}${chip(88, 36, "#f97316", db, "data")}` : ""}
  </svg>`;
}

// score 100 → aiguille sur le vert, 0 → sur le rouge ; null → position de repos (vers le haut)
export function setLogoHealth(score) {
  const deg = score == null ? 0 : A0 + 40 + (1 - Math.max(0, Math.min(100, score)) / 100) * (A1 - A0 - 55);
  document.querySelectorAll(".logo-needle").forEach((n) => { n.style.transform = `rotate(${deg.toFixed(1)}deg)`; });
}

// allume brièvement les pastilles des classes qui émettent
export function pulseLogo(active) {
  document.querySelectorAll(".logo-chip").forEach((c) => c.classList.toggle("on", !!active[c.dataset.c]));
}
