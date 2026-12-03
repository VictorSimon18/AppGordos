// Detalle de restaurante: resumen, platos más repetidos e historial de visitas con sus platos y estrellas.

import { restaurantById, restaurantSummary, visits, dishes, dishesOfRestaurant, groupDishes } from "../data.js";
import { getState } from "../state.js";
import { esc, fmtDate, fmtMoney, fmtNum, starsHTML } from "../ui.js";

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
        ${vs.length ? `<div class="list">${vs.map(v => {
          const ds = dishes(v.id);
          return `<div class="row" style="align-items:flex-start;flex-wrap:wrap"><div class="grow">
            <div class="t">${fmtDate(v.fecha)} <span class="tag">${v.tipo === "cena" ? "🌙 Cena" : "☀️ Comida"}</span>${v.precioTotal != null ? ` <span class="tag" style="background:#e3f6ea;color:#1f8a4c">${fmtMoney(v.precioTotal)}</span>` : ""}</div>
            ${v.notas ? `<div class="small muted">${esc(v.notas)}</div>` : ""}
            ${ds.map(d => `<div class="row" style="padding:5px 0"><div class="grow"><span class="t" style="font-weight:700">${esc(d.nombre)}</span> <span class="tag who">${esc(people[d.quien] || d.quien)}</span>${d.comentario ? `<div class="small muted">“${esc(d.comentario)}”</div>` : ""}</div>${starsHTML(d.valoracion, "sm")}</div>`).join("")}
          </div><a class="btn small ghost" href="#/visita/${esc(v.id)}">Editar</a></div>`;
        }).join("")}</div>` : `<div class="empty-state"><span class="big">🍽️</span>Todavía no habéis ido. ¡A por la primera!</div>`}
      </section>`;
  }
};
