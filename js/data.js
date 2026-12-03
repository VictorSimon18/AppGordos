// Operaciones sobre los datos: altas, ediciones, borrados lógicos y consultas.
// Toda escritura pasa por aquí para sellar `updatedAt` (necesario para fusionar entre dispositivos).

import { getState, update } from "./state.js";
import { uuid, nowISO, toISODate, parseDate } from "./ui.js";
import { removePhoto } from "./photos.js";

const live = a => a.filter(x => !x.deleted);

// ---------- Consultas
export const restaurants = ({ archived = false } = {}) =>
  live(getState().restaurants).filter(r => archived || !r.archived).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
export const restaurantById = id => getState().restaurants.find(r => r.id === id && !r.deleted);

/** Visitas vivas de restaurantes vivos, de la más reciente a la más antigua */
export function visits(rid = null) {
  const s = getState();
  const ok = new Set(live(s.restaurants).map(r => r.id));
  return live(s.visits).filter(v => ok.has(v.restauranteId) && (!rid || v.restauranteId === rid))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.updatedAt.localeCompare(a.updatedAt));
}
export const visitById = id => getState().visits.find(v => v.id === id && !v.deleted);
export function dishes(visitId = null) {
  const s = getState();
  const ok = new Set(visits().map(v => v.id));
  return live(s.dishes).filter(d => ok.has(d.visitaId) && (!visitId || d.visitaId === visitId));
}
/** Platos de un restaurante, con su visita adjunta */
export function dishesOfRestaurant(rid) {
  const vs = new Map(visits(rid).map(v => [v.id, v]));
  return live(getState().dishes).filter(d => vs.has(d.visitaId)).map(d => ({ ...d, visita: vs.get(d.visitaId) }));
}
/** Todos los platos con su visita y restaurante */
export function allDishesFull() {
  const rs = new Map(restaurants({ archived: true }).map(r => [r.id, r]));
  const vs = new Map(visits().map(v => [v.id, v]));
  return live(getState().dishes).filter(d => vs.has(d.visitaId)).map(d => {
    const visita = vs.get(d.visitaId);
    return { ...d, visita, restaurante: rs.get(visita.restauranteId) };
  }).filter(d => d.restaurante);
}

export const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
export const normName = s => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

export function restaurantSummary(rid) {
  const vs = visits(rid), ds = dishesOfRestaurant(rid);
  return { visits: vs.length, avg: avg(ds.map(d => d.valoracion)), last: vs[0]?.fecha || null, spent: vs.reduce((a, v) => a + (v.precioTotal || 0), 0) };
}

/** Platos agrupados por nombre normalizado: { nombre, count, avg, ratings } (más repetidos primero) */
export function groupDishes(list) {
  const map = new Map();
  for (const d of list) {
    const k = normName(d.nombre);
    const g = map.get(k) || { key: k, nombre: d.nombre.trim(), count: 0, ratings: [], items: [] };
    g.count++; g.ratings.push(d.valoracion); g.items.push(d);
    map.set(k, g);
  }
  return [...map.values()].map(g => ({ ...g, avg: avg(g.ratings) }));
}

/** Nombres de platos ya usados en un restaurante (para autocompletar) */
export const dishNameSuggestions = rid => groupDishes(dishesOfRestaurant(rid)).sort((a, b) => b.count - a.count).map(g => g.nombre);

// ---------- Escrituras
export function saveRestaurant(r) {
  update(s => {
    const i = s.restaurants.findIndex(x => x.id === r.id);
    const rec = { archived: false, deleted: false, ...(i >= 0 ? s.restaurants[i] : {}), ...r, updatedAt: nowISO() };
    if (i >= 0) s.restaurants[i] = rec; else s.restaurants.push(rec);
  });
}
export const newRestaurant = ({ nombre, color, emoji }) => { const id = uuid(); saveRestaurant({ id, nombre, color, emoji }); return id; };

export function savePeople(people) {
  update(s => { s.settings.people = { ...s.settings.people, ...people }; s.settings.updatedAt = nowISO(); });
}

/** Guarda una visita y sus platos. Los platos que ya no están en la lista se marcan como borrados. */
export function saveVisit(visit, dishList = []) {
  update(s => {
    const now = nowISO();
    const id = visit.id || uuid();
    const i = s.visits.findIndex(x => x.id === id);
    const rec = { deleted: false, ...(i >= 0 ? s.visits[i] : {}), ...visit, id, updatedAt: now };
    if (i >= 0) s.visits[i] = rec; else s.visits.push(rec);
    const keep = new Set();
    for (const d of dishList) {
      const did = d.id || uuid(); keep.add(did);
      const j = s.dishes.findIndex(x => x.id === did);
      const drec = { deleted: false, ...(j >= 0 ? s.dishes[j] : {}), ...d, id: did, visitaId: id, updatedAt: now };
      if (j >= 0) {
        // solo se retoca la fecha si cambió algo, para no pisar ediciones ajenas sin necesidad
        const old = s.dishes[j];
        if (!old.deleted && ["nombre", "quien", "valoracion", "comentario"].every(k => (old[k] ?? "") === (drec[k] ?? ""))) continue;
        s.dishes[j] = drec;
      } else s.dishes.push(drec);
    }
    for (const d of s.dishes) if (d.visitaId === id && !d.deleted && !keep.has(d.id)) { d.deleted = true; d.updatedAt = now; }
  });
}

export function deleteVisit(id) {
  if (visitById(id)?.fotoV) removePhoto(id).catch(console.error);
  update(s => {
    const now = nowISO();
    const v = s.visits.find(x => x.id === id); if (v) { v.deleted = true; v.updatedAt = now; }
    for (const d of s.dishes) if (d.visitaId === id && !d.deleted) { d.deleted = true; d.updatedAt = now; }
  });
}

// ---------- Utilidades de calendario (estadísticas)
export const monthOf = iso => iso.slice(0, 7);
/** Lunes de la semana de una fecha (AAAA-MM-DD) */
export function weekStart(iso) {
  const d = parseDate(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}
