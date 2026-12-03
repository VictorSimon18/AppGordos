// Inicio: favoritos arriba y lista de restaurantes como tarjetas.

import { restaurants, restaurantSummary, saveRestaurant } from "../data.js";
import { esc, fmtDateShort, fmtNum } from "../ui.js";

const card = ({ r, s }) => `
  <div class="rcard ${s.visits ? "" : "empty"}" style="--c:${esc(r.color)}">
    <a class="rlink" href="#/r/${esc(r.id)}" aria-label="${esc(r.nombre)}">
      ${s.avg != null ? `<span class="score">★ ${fmtNum(s.avg)}</span>` : ""}
      <div class="logo">${esc(r.emoji || "🍽️")}</div>
      <div class="name">${esc(r.nombre)}</div>
      <div class="meta">${s.visits ? `${s.visits} ${s.visits === 1 ? "visita" : "visitas"} · ${fmtDateShort(s.last)}` : "Sin visitas"}</div>
    </a>
    <button class="fav ${r.favorite ? "on" : ""}" type="button" data-fav="${esc(r.id)}" aria-pressed="${!!r.favorite}" aria-label="${r.favorite ? "Quitar de favoritos" : "Añadir a favoritos"}">${r.favorite ? "❤️" : "🤍"}</button>
  </div>`;

export default {
  render(root) {
    const rs = restaurants().map(r => ({ r, s: restaurantSummary(r.id) }));
    const total = rs.reduce((a, x) => a + x.s.visits, 0);
    // los que tienen visitas primero (más recientes arriba), luego el resto por nombre
    rs.sort((a, b) => (b.s.last || "").localeCompare(a.s.last || "") || a.r.nombre.localeCompare(b.r.nombre, "es"));
    const favs = rs.filter(x => x.r.favorite), rest = rs.filter(x => !x.r.favorite);
    root.innerHTML = `
      <div class="page-h"><div><h1>¿Qué hemos comido?</h1><p class="muted small" style="margin:4px 0 0">${total ? `${total} ${total === 1 ? "visita apuntada" : "visitas apuntadas"}` : "Aún no hay visitas. ¡Toca el + y estrena la app!"}</p></div></div>
      ${favs.length ? `<section><h2 class="sec-h">❤️ Favoritos</h2><div class="grid">${favs.map(card).join("")}</div></section>` : ""}
      <section>${favs.length ? `<h2 class="sec-h">Todos los restaurantes</h2>` : ""}
        ${rest.length ? `<div class="grid">${rest.map(card).join("")}</div>` : ""}
        ${!favs.length ? `<p class="hint" style="margin-top:12px">Toca el 🤍 de un restaurante para ponerlo en favoritos.</p>` : ""}
      </section>`;
    root.onclick = e => {
      const b = e.target.closest("[data-fav]"); if (!b) return;
      saveRestaurant({ id: b.dataset.fav, favorite: b.getAttribute("aria-pressed") !== "true" });
    };
  }
};
