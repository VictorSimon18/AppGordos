// Detalle de restaurante: resumen, platos más repetidos e historial de visitas con sus platos y estrellas.

import { restaurantById, restaurantSummary, visits, dishes, dishesOfRestaurant, groupDishes } from "../data.js";
import { getState } from "../state.js";
import { esc, fmtDate, fmtMoney, fmtNum, starsHTML, openSheet } from "../ui.js";
import { getPhoto } from "../photos.js";

export default {
  render(root, [id]) {
    const r = restaurantById(id);
    if (!r) { root.innerHTML = `<div class="empty-state"><span class="big">🤷</span>Ese restaurante no existe.<p><a class="btn" href="#/">Volver</a></p></div>`; return; }
    const { people } = getState().settings;
    const s = restaurantSummary(id), vs = visits(id);
    const top = groupDishes(dishesOfRestaurant(id)).filter(g => g.count > 1).sort((a, b) => b.count - a.count || b.avg - a.avg).slice(0, 5);

    root.innerHTML = `
      <a class="back" href="#/">← Restaurantes</a>
      <section class="hero" style="--c:${esc(r.color)}">
        <div class="logo">${esc(r.emoji || "🍽️")}</div><h1>${esc(r.nombre)}</h1>
        <div class="kpis"><div class="kpi"><b>${s.visits}</b><span>visitas</span></div><div class="kpi"><b>${s.avg != null ? fmtNum(s.avg) + " ★" : "–"}</b><span>nota media</span></div><div class="kpi"><b>${s.spent ? fmtMoney(s.spent) : "–"}</b><span>gastado</span></div></div>
        <p style="margin:12px 0 0"><a class="btn small" style="color:#2b1b12" href="#/visita/nueva?r=${esc(id)}">+ Nueva visita aquí</a></p>
      </section>
      ${top.length ? `<section class="card"><div class="card-h"><h2>🔁 Lo que más repetimos</h2></div><div class="list">${top.map(g => `
        <div class="row"><div class="grow"><div class="t">${esc(g.nombre)}</div><div class="small muted">${g.count} veces</div></div>${starsHTML(g.avg, "sm")}<span class="rate-val">${fmtNum(g.avg)}</span></div>`).join("")}</div></section>` : ""}
      <section class="card"><div class="card-h"><h2>Historial</h2></div>
        ${vs.length ? `<div class="visits">${vs.map(v => {
          const ds = dishes(v.id);
          return `<article class="visit">
            <div class="visit-h"><div><div class="visit-date">${fmtDate(v.fecha)}</div>
              <div class="visit-tags"><span class="tag">${v.tipo === "cena" ? "🌙 Cena" : "☀️ Comida"}</span>${v.precioTotal != null ? `<span class="tag money">${fmtMoney(v.precioTotal)}</span>` : ""}</div></div>
              <a class="edit" href="#/visita/${esc(v.id)}" aria-label="Editar visita">✏️ Editar</a></div>
            ${v.fotoV ? `<div class="visit-photo" data-photo="${esc(v.id)}" data-v="${esc(v.fotoV)}"><span>📷 Foto en camino…</span></div>` : ""}
            ${v.notas ? `<p class="visit-note">${esc(v.notas)}</p>` : ""}
            ${ds.length ? `<ul class="dish-lines">${ds.map(d => `<li><div class="dl-main"><span class="dl-name">${esc(d.nombre)}</span> <span class="tag who">${esc(people[d.quien] || d.quien)}</span>${d.comentario ? `<div class="small muted">“${esc(d.comentario)}”</div>` : ""}</div>${starsHTML(d.valoracion, "sm")}</li>`).join("")}</ul>` : ""}
          </article>`;
        }).join("")}</div>` : `<div class="empty-state"><span class="big">🍽️</span>Todavía no habéis ido. ¡A por la primera!</div>`}
      </section>`;

    // las fotos viven en IndexedDB: se cargan después de pintar
    root.querySelectorAll("[data-photo]").forEach(async el => {
      const data = await getPhoto(el.dataset.photo, el.dataset.v);
      if (!data) return;
      el.innerHTML = `<img src="${data}" alt="Foto de la visita" loading="lazy">`;
      el.classList.add("has");
      el.addEventListener("click", () => openSheet(`<img class="photo-full" src="${data}" alt="Foto de la visita"><button class="btn" type="button" data-close>Cerrar</button>`));
    });
  }
};
