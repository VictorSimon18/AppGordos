// Fusión automática de dos estados (el de este dispositivo y el de la nube), registro a registro.
//
// Función PURA: no toca el DOM, IndexedDB ni la red, y no modifica sus argumentos.
//
// Reglas:
//  - Cada restaurante, visita y plato se identifica por `id` y lleva `updatedAt` (ISO).
//  - Si el registro solo está en un lado, se conserva (alta en uno de los lados).
//  - Si está en los dos, gana el de `updatedAt` más reciente. Si a alguno le falta `updatedAt` (o es
//    inválido) o hay empate exacto, gana el REMOTO.
//  - Los borrados son lógicos (`deleted: true` + `updatedAt`), así que "borrado vs edición" se resuelve
//    igual que cualquier otra edición: gana lo más reciente.
//  - Los tombstones (registros borrados) con más de 90 días se podan del resultado.
//  - Los ajustes (nombres de las personas) se tratan como un registro más, con `settings.updatedAt`.
//  - Resultado canónico: los arrays salen ordenados por id, de modo que merge(a, b) y merge(b, a)
//    dan lo mismo salvo empates exactos de `updatedAt` entre versiones distintas.

export const COLLECTIONS = ["restaurants", "visits", "dishes"];
export const TOMBSTONE_DAYS = 90;

const time = iso => { const t = typeof iso === "string" ? Date.parse(iso) : NaN; return Number.isNaN(t) ? null : t; };

/** Elige entre la versión local y la remota de un mismo registro (cualquiera puede ser undefined) */
export function pick(local, remote) {
  if (!local) return remote;
  if (!remote) return local;
  const l = time(local.updatedAt), r = time(remote.updatedAt);
  if (l === null || r === null) return remote;
  return l > r ? local : remote;
}

function mergeList(local = [], remote = []) {
  const map = new Map();
  for (const x of local) if (x && x.id) map.set(x.id, { l: x });
  for (const x of remote) if (x && x.id) map.set(x.id, { ...(map.get(x.id) || {}), r: x });
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, { l, r }]) => pick(l, r));
}

export function pruneTombstones(list, nowMs, days = TOMBSTONE_DAYS) {
  const limit = nowMs - days * 864e5;
  return list.filter(x => !(x.deleted && time(x.updatedAt) !== null && time(x.updatedAt) < limit));
}

export function mergeStates(local, remote, { now = Date.now(), pruneDays = TOMBSTONE_DAYS } = {}) {
  if (!remote) return structuredClone(local);
  if (!local) return structuredClone(remote);
  const out = { ...structuredClone(remote), ...structuredClone(local) };   // campos sueltos: gana lo local salvo lo que se decide abajo
  out.version = Math.max(local.version || 1, remote.version || 1);
  const created = [local.createdAt, remote.createdAt].filter(c => time(c) !== null).sort();
  if (created.length) out.createdAt = created[0];
  out.settings = structuredClone(pick(local.settings, remote.settings));
  for (const c of COLLECTIONS) out[c] = structuredClone(pruneTombstones(mergeList(local[c], remote[c]), now, pruneDays));
  return out;
}
