// Utilidades de interfaz: escape de HTML, fechas, avisos, hojas modales y estrellas.

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
export const nowISO = () => new Date().toISOString();

// ---- Fechas (siempre en hora local, formato AAAA-MM-DD)
export const toISODate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayISO = () => toISODate(new Date());
export const parseDate = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const fmtDate = iso => new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(parseDate(iso));
export const fmtDateShort = iso => new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(parseDate(iso));
export const fmtMonth = ym => { const [y, m] = ym.split("-").map(Number); return new Intl.DateTimeFormat("es-ES", { month: "short", year: "2-digit" }).format(new Date(y, m - 1, 1)); };
export const fmtMoney = n => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n || 0);
export const fmtNum = (n, d = 1) => n == null ? "–" : new Intl.NumberFormat("es-ES", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(n);
export function daysSince(iso) { return Math.floor((parseDate(todayISO()) - parseDate(iso)) / 864e5); }
export function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "ahora mismo";
  const m = Math.round(s / 60); if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

// ---- Avisos
export function toast(msg, { error = false, ms = 2600 } = {}) {
  const box = document.getElementById("toasts");
  const el = Object.assign(document.createElement("div"), { className: "toast" + (error ? " err" : ""), textContent: msg });
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#ff5a1f", "#ffc93c", "#2fb463", "#e5383b", "#5b3bb0"];
  for (let i = 0; i < 36; i++) {
    const el = document.createElement("i");
    el.className = "confetti";
    el.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % 5]};animation-delay:${Math.random() * .4}s;animation-duration:${1.1 + Math.random() * .9}s;border-radius:${i % 3 ? "2px" : "50%"}`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
}

// ---- Hojas modales
let current = null;
export function openSheet(html, { onOpen, onClose } = {}) {
  closeSheet();
  const back = document.createElement("div");
  back.className = "sheet-back";
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  const sheet = back.firstElementChild;
  back.addEventListener("click", e => { if (e.target === back || e.target.closest("[data-close]")) closeSheet(); });
  document.body.appendChild(back);
  current = { back, onClose };
  onOpen?.(sheet);
  return sheet;
}
export function closeSheet() {
  if (!current) return;
  const { back, onClose } = current;
  current = null;
  back.remove();
  onClose?.();
}
addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

export function confirmSheet({ title, text = "", ok = "Aceptar", danger = false }) {
  return new Promise(resolve => {
    let answered = false;
    openSheet(`<h2>${esc(title)}</h2>${text ? `<p class="hint">${esc(text)}</p>` : ""}
      <div class="btn-row"><button class="btn" type="button" data-close>Cancelar</button><button class="btn ${danger ? "danger" : "primary"}" type="button" data-ok>${esc(ok)}</button></div>`, {
      onOpen: el => el.querySelector("[data-ok]").addEventListener("click", () => { answered = true; closeSheet(); resolve(true); }),
      onClose: () => { if (!answered) resolve(false); }
    });
  });
}

// ---- Estrellas (0–5, con medias)
const starFill = (v, i) => Math.max(0, Math.min(1, v - i));
export function starsHTML(v, size = "") {
  return `<span class="stars ${size}" aria-label="${v} de 5">${[0, 1, 2, 3, 4].map(i => `<span class="star" style="--f:${starFill(v, i)}"></span>`).join("")}</span>`;
}
/** Selector de estrellas editable. Pulsar la mitad izquierda da media estrella; pulsar la nota actual la quita. */
export function starPicker(value, onChange, size = "lg") {
  const wrap = document.createElement("span");
  wrap.className = `stars ${size}`;
  wrap.setAttribute("role", "slider");
  wrap.setAttribute("aria-valuemin", "0.5"); wrap.setAttribute("aria-valuemax", "5");
  const paint = () => {
    wrap.setAttribute("aria-valuenow", value || 0);
    wrap.innerHTML = [0, 1, 2, 3, 4].map(i => `<span class="star" style="--f:${starFill(value || 0, i)}"><button type="button" class="half l" data-v="${i + .5}" aria-label="${i + .5} estrellas"></button><button type="button" class="half r" data-v="${i + 1}" aria-label="${i + 1} estrellas"></button></span>`).join("");
  };
  wrap.addEventListener("click", e => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    const v = Number(b.dataset.v);
    value = v === value ? 0 : v;
    paint(); onChange(value);
  });
  paint();
  return wrap;
}
