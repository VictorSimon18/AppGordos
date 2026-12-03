// Ranking: mejores y peores platos (global y por restaurante), restaurante favorito y Simón vs María.

import { allDishesFull, restaurants, restaurantSummary, avg, normName } from "../data.js";
import { getState } from "../state.js";
import { esc, starsHTML, fmtNum } from "../ui.js";

let filter = "all";   // "all" o id de restaurante

export default {
  render(root) {
    const { people } = getState().settings;
    const all = allDishesFull();
    if (!all.length) { root.innerHTML = `<h1>Ranking</h1><div class="card empty-state"><span class="big">🏆</span>Cuando apuntéis platos con estrellas, aquí aparecerá el ranking.</div>`; return; }
    if (filter !== "all" && !all.some(d => d.restaurante.id === filter)) filter = "all";

    const withDishes = restaurants({ archived: true }).filter(r => all.some(d => d.restaurante.id === r.id));
    const list = filter === "all" ? all : all.filter(d => d.restaurante.id === filter);
    // en el ranking global, el mismo nombre en dos restaurantes son platos distintos
    const groups = regroup(list, filter === "all");
    const best = [...groups].sort((a, b) => b.avg - a.avg || b.count - a.count);
    const n = Math.min(5, Math.floor(best.length / 2) || 1);
    const top = best.slice(0, n);
    const worst = best.length > 1 ? [...best].reverse().slice(0, n) : [];

    // restaurante favorito
    const favs = withDishes.map(r => ({ r, s: restaurantSummary(r.id) })).filter(x => x.s.avg != null).sort((a, b) => b.s.avg - a.s.avg || b.s.visits - a.s.visits);

    // comparativa
    const per = slot => { const ds = list.filter(d => d.quien === slot); return { n: ds.length, avg: avg(ds.map(d => d.valoracion)) }; };
    const p1 = per("p1"), p2 = per("p2");

    const row = (g, i, medal) => `<div class="rank"><span class="pos">${medal ? ["🥇", "🥈", "🥉"][i] || i + 1 : i + 1}</span>
      <div class="grow" style="flex:1;min-width:0"><div class="t" style="font-weight:800;overflow-wrap:anywhere">${esc(g.nombre)}</div><div class="small muted">${filter === "all" ? `${esc(g.rest.emoji || "")} ${esc(g.rest.nombre)} · ` : ""}${g.count} ${g.count === 1 ? "vez" : "veces"}</div></div>
      ${starsHTML(g.avg, "sm")}<span class="rate-val">${fmtNum(g.avg)}</span></div>`;

    root.innerHTML = `
      <h1>Ranking</h1>
      <div class="chips" id="chips"><button class="chip ${filter === "all" ? "on" : ""}" data-f="all">Global</button>${withDishes.map(r => `<button class="chip ${filter === r.id ? "on" : ""}" data-f="${esc(r.id)}">${esc(r.emoji || "")} ${esc(r.nombre)}</button>`).join("")}</div>
      <div class="cols">
        <section class="card"><div class="card-h"><h2>😍 Los mejores</h2></div><div class="list">${top.map((g, i) => row(g, i, true)).join("")}</div></section>
        ${worst.length ? `<section class="card"><div class="card-h"><h2>🤢 Los peores</h2></div><div class="list">${worst.map((g, i) => row(g, i, false)).join("")}</div></section>` : ""}
      </div>
      ${filter === "all" && favs.length ? `<section class="card"><div class="card-h"><h2>❤️ Restaurante favorito</h2></div>
        <div class="hero" style="--c:${esc(favs[0].r.color)};margin-bottom:10px"><div class="logo">${esc(favs[0].r.emoji || "")}</div><h2 style="font-size:22px">${esc(favs[0].r.nombre)}</h2><p style="margin:4px 0 0;font-weight:700">★ ${fmtNum(favs[0].s.avg)} de media · ${favs[0].s.visits} ${favs[0].s.visits === 1 ? "visita" : "visitas"}</p></div>
        ${favs.map(x => `<div class="bar-row" style="--c:${esc(x.r.color)}"><span>${esc(x.r.nombre)}</span><div class="bar"><i style="width:${x.s.avg / 5 * 100}%"></i></div><b class="num">${fmtNum(x.s.avg)}</b></div>`).join("")}</section>` : ""}
      <section class="card"><div class="card-h"><h2>⚔️ ${esc(people.p1)} vs ${esc(people.p2)}</h2></div>
        <div class="vs"><div class="p1"><b>${p1.avg != null ? fmtNum(p1.avg) : "–"}</b><span class="small muted">${esc(people.p1)} · ${p1.n} ${p1.n === 1 ? "plato" : "platos"}</span></div><span class="muted">nota media</span><div class="p2"><b>${p2.avg != null ? fmtNum(p2.avg) : "–"}</b><span class="small muted">${esc(people.p2)} · ${p2.n} ${p2.n === 1 ? "plato" : "platos"}</span></div></div>
        ${p1.avg != null && p2.avg != null ? `<p class="hint" style="text-align:center;margin-top:10px">${p1.avg === p2.avg ? "Empate técnico 🤝" : `${esc(p1.avg > p2.avg ? people.p1 : people.p2)} es ${fmtNum(Math.abs(p1.avg - p2.avg))} ${Math.abs(p1.avg - p2.avg) === 1 ? "punto" : "puntos"} más generoso/a con las estrellas`}</p>` : ""}
      </section>`;

    root.querySelector("#chips").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; this.render(root); } });
  }
};

/** Agrupa por nombre (y por restaurante cuando el ranking es global) y adjunta el restaurante */
function regroup(list, byRestaurant) {
  const map = new Map();
  for (const d of list) {
    const k = (byRestaurant ? d.restaurante.id + "|" : "") + normName(d.nombre);
    const g = map.get(k) || { nombre: d.nombre.trim(), rest: d.restaurante, count: 0, ratings: [] };
    g.count++; g.ratings.push(d.valoracion);
    map.set(k, g);
  }
  return [...map.values()].map(g => ({ ...g, avg: avg(g.ratings) }));
}
