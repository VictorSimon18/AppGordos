// Estadísticas: visitas por mes, gasto, plato más pedido y racha de semanas con visita.

import { visits, allDishesFull, restaurantById, groupDishes, monthOf, weekStart } from "../data.js";
import { esc, fmtMonth, fmtMoney, fmtNum, parseDate, toISODate, todayISO } from "../ui.js";

/** Últimos N meses (AAAA-MM), el actual incluido */
function lastMonths(n) {
  const d = new Date(); d.setDate(1);
  return Array.from({ length: n }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - (n - 1 - i), 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; });
}

/** Racha actual (semanas seguidas con visita; la semana en curso cuenta si ya hay visita, y si aún no, no corta) y mejor racha */
export function weekStreaks(dates, today = todayISO()) {
  const weeks = new Set(dates.map(weekStart));
  const prev = iso => { const d = parseDate(iso); d.setDate(d.getDate() - 7); return toISODate(d); };
  let w = weekStart(today);
  if (!weeks.has(w)) w = prev(w);
  let current = 0;
  while (weeks.has(w)) { current++; w = prev(w); }
  let best = 0;
  for (const x of weeks) { if (weeks.has(prev(x))) continue; let n = 0, y = x; const next = iso => { const d = parseDate(iso); d.setDate(d.getDate() + 7); return toISODate(d); }; while (weeks.has(y)) { n++; y = next(y); } best = Math.max(best, n); }
  return { current, best };
}

const vbars = (items, fmt) => {
  const max = Math.max(...items.map(i => i.v), 1);
  return `<div class="vbars">${items.map(i => `<div class="vb"><span class="vv">${i.v ? fmt(i.v) : ""}</span><div class="vcol"><i style="height:${i.v / max * 100}%"></i></div><span class="vl">${esc(i.l)}</span></div>`).join("")}</div>`;
};

export default {
  render(root) {
    const vs = visits();
    if (!vs.length) { root.innerHTML = `<h1>Estadísticas</h1><div class="card empty-state"><span class="big">📊</span>Apunta algunas visitas y aquí verás los números.</div>`; return; }

    const months = lastMonths(12);
    const perMonth = Object.fromEntries(months.map(m => [m, { n: 0, eur: 0 }]));
    for (const v of vs) { const m = perMonth[monthOf(v.fecha)]; if (m) { m.n++; m.eur += v.precioTotal || 0; } }
    const priced = vs.filter(v => v.precioTotal != null);
    const byRest = new Map();
    for (const v of priced) byRest.set(v.restauranteId, (byRest.get(v.restauranteId) || 0) + v.precioTotal);
    const spentRest = [...byRest.entries()].map(([id, eur]) => ({ r: restaurantById(id), eur })).filter(x => x.r).sort((a, b) => b.eur - a.eur);
    const maxRest = spentRest[0]?.eur || 1;
    const topDishes = groupDishes(allDishesFull()).sort((a, b) => b.count - a.count || b.avg - a.avg).slice(0, 5);
    const { current, best } = weekStreaks(vs.map(v => v.fecha));
    const total = priced.reduce((a, v) => a + v.precioTotal, 0);

    root.innerHTML = `
      <h1>Estadísticas</h1>
      <div class="grid" style="grid-template-columns:repeat(2,1fr)">
        <div class="card" style="text-align:center"><b style="font-size:34px;font-weight:900">${current}</b> <span style="font-size:28px">${current ? "🔥" : "💤"}</span><div class="small muted">${current === 1 ? "semana seguida" : "semanas seguidas"} con visita</div><div class="small muted">Mejor racha: ${best}</div></div>
        <div class="card" style="text-align:center"><b style="font-size:34px;font-weight:900">${vs.length}</b> <span style="font-size:28px">🍔</span><div class="small muted">${vs.length === 1 ? "visita" : "visitas"} en total</div>${priced.length ? `<div class="small muted">${fmtMoney(total)} · media ${fmtMoney(total / priced.length)}</div>` : ""}</div>
      </div>
      <section class="card"><div class="card-h"><h2>📅 Visitas por mes</h2></div>${vbars(months.map(m => ({ l: fmtMonth(m).slice(0, 3), v: perMonth[m].n })), v => v)}</section>
      ${priced.length ? `<div class="cols"><section class="card"><div class="card-h"><h2>💶 Gasto por mes</h2></div>${vbars(months.map(m => ({ l: fmtMonth(m).slice(0, 3), v: perMonth[m].eur })), v => Math.round(v))}</section>
        <section class="card"><div class="card-h"><h2>💶 Gasto por restaurante</h2></div>${spentRest.map(x => `<div class="bar-row" style="--c:${esc(x.r.color)}"><span>${esc(x.r.nombre)}</span><div class="bar"><i style="width:${x.eur / maxRest * 100}%"></i></div><b class="num">${fmtMoney(x.eur)}</b></div>`).join("")}<p class="hint" style="margin-top:6px">Solo cuentan las visitas con precio.</p></section></div>` : `<section class="card"><p class="hint">💶 Pon el precio total al apuntar una visita para ver aquí el gasto por mes y por restaurante.</p></section>`}
      ${topDishes.length ? `<section class="card"><div class="card-h"><h2>🍟 Lo más pedido</h2></div><div class="list">${topDishes.map((g, i) => `<div class="rank"><span class="pos">${i + 1}</span><div style="flex:1;min-width:0"><div style="font-weight:800;overflow-wrap:anywhere">${esc(g.nombre)}</div><div class="small muted">★ ${fmtNum(g.avg)} de media</div></div><b>${g.count}×</b></div>`).join("")}</div></section>` : ""}`;
  }
};
