// Inicio: lista de restaurantes como tarjetas.

import { restaurants, restaurantSummary } from "../data.js";
import { esc, fmtDateShort, fmtNum } from "../ui.js";

export default {
  render(root) {
    const rs = restaurants().map(r => ({ r, s: restaurantSummary(r.id) }));
    const total = rs.reduce((a, x) => a + x.s.visits, 0);
    // los que tienen visitas primero (más recientes arriba), luego el resto por nombre
    rs.sort((a, b) => (b.s.last || "").localeCompare(a.s.last || "") || a.r.nombre.localeCompare(b.r.nombre, "es"));
    root.innerHTML = `
      <div class="page-h"><div><h1>¿Qué hemos comido?</h1><p class="muted small" style="margin:4px 0 0">${total ? `${total} ${total === 1 ? "visita apuntada" : "visitas apuntadas"}` : "Aún no hay visitas. ¡Toca el + y estrena la app!"}</p></div></div>
      <div class="grid">${rs.map(({ r, s }) => `
        <a class="rcard ${s.visits ? "" : "empty"}" style="--c:${esc(r.color)}" href="#/r/${esc(r.id)}">
          ${s.avg != null ? `<span class="score">★ ${fmtNum(s.avg)}</span>` : ""}
          <div class="logo">${esc(r.emoji || "🍽️")}</div>
          <div class="name">${esc(r.nombre)}</div>
          <div class="meta">${s.visits ? `${s.visits} ${s.visits === 1 ? "visita" : "visitas"} · ${fmtDateShort(s.last)}` : "Sin visitas"}</div>
        </a>`).join("")}
      </div>`;
  }
};
