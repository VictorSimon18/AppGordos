// Tests de mergeStates. Se ejecutan en Node (`npm test` o `node js/merge.test.js`)
// o en el navegador (abre js/merge.test.html con un servidor local).

import { mergeStates, pick } from "./merge.js";

const results = [];
const test = (name, fn) => { try { fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
const eq = (a, b, msg = "") => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${msg}\n  obtenido: ${x}\n  esperado: ${y}`); };

const NOW = Date.parse("2026-12-03T12:00:00Z");
const at = d => `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z`;
const st = (p = {}) => ({ version: 1, createdAt: at(1), settings: { people: { p1: "Simón", p2: "María" }, updatedAt: at(1) }, restaurants: [], visits: [], dishes: [], ...p });
const rest = (id, nombre, d, extra = {}) => ({ id, nombre, color: "#fff", emoji: "🍔", archived: false, deleted: false, updatedAt: at(d), ...extra });
const visit = (id, d, extra = {}) => ({ id, restauranteId: "r1", fecha: "2026-12-02", tipo: "cena", precioTotal: null, notas: "", deleted: false, updatedAt: at(d), ...extra });
const dish = (id, nombre, d, extra = {}) => ({ id, visitaId: "v1", nombre, quien: "p1", valoracion: 4, comentario: "", deleted: false, updatedAt: at(d), ...extra });
const M = (a, b) => mergeStates(a, b, { now: NOW });
const byId = (list, id) => list.find(x => x.id === id);

test("alta en ambos lados: se conservan los registros de los dos", () => {
  const a = st({ visits: [visit("v1", 2)], dishes: [dish("d1", "Big Mac", 2)] });
  const b = st({ visits: [visit("v2", 3)], dishes: [dish("d2", "Whopper", 3, { visitaId: "v2" })] });
  const m = M(a, b);
  eq(m.visits.map(v => v.id), ["v1", "v2"]);
  eq(m.dishes.map(d => d.id), ["d1", "d2"]);
  eq(M(b, a), m, "debe dar lo mismo al intercambiar los lados");
});

test("edición del mismo registro: gana el updatedAt más reciente (local o remoto)", () => {
  const local = st({ restaurants: [rest("r1", "McDonald's (local)", 5)] });
  const remote = st({ restaurants: [rest("r1", "McDonald's (remoto)", 4)] });
  eq(M(local, remote).restaurants[0].nombre, "McDonald's (local)");
  eq(M(remote, local).restaurants[0].nombre, "McDonald's (local)");
  const remoteNewer = st({ restaurants: [rest("r1", "McDonald's (remoto)", 9)] });
  eq(M(local, remoteNewer).restaurants[0].nombre, "McDonald's (remoto)");
});

test("falta updatedAt o hay empate: gana el remoto", () => {
  const l = { id: "x", nombre: "local", updatedAt: at(5) }, r = { id: "x", nombre: "remoto" };
  eq(pick(l, r).nombre, "remoto");
  eq(pick({ id: "x", nombre: "local" }, { id: "x", nombre: "remoto", updatedAt: at(2) }).nombre, "remoto");
  eq(pick({ ...l, updatedAt: at(5) }, { ...r, updatedAt: at(5) }).nombre, "remoto");
  eq(pick({ ...l, updatedAt: "basura" }, { ...r, updatedAt: at(1) }).nombre, "remoto");
});

test("borrado vs edición: gana lo más reciente en cada sentido", () => {
  const edited = st({ dishes: [dish("d1", "Nuevo nombre", 7)] });
  const deleted = st({ dishes: [dish("d1", "Viejo", 6, { deleted: true })] });
  eq(byId(M(edited, deleted).dishes, "d1").deleted, false, "la edición posterior sobrevive al borrado");
  eq(byId(M(edited, deleted).dishes, "d1").nombre, "Nuevo nombre");
  const deletedLater = st({ dishes: [dish("d1", "Viejo", 8, { deleted: true })] });
  eq(byId(M(edited, deletedLater).dishes, "d1").deleted, true, "el borrado posterior gana a la edición");
  eq(byId(M(deletedLater, edited).dishes, "d1").deleted, true);
});

test("el borrado se propaga y no se 'resucita' con una copia antigua", () => {
  const old = st({ visits: [visit("v1", 2)] });
  const del = st({ visits: [visit("v1", 5, { deleted: true })] });
  eq(M(old, del).visits[0].deleted, true);
  eq(M(del, old).visits[0].deleted, true);
});

test("ajustes: gana la versión más reciente", () => {
  const a = st({ settings: { people: { p1: "Simón", p2: "Mari" }, updatedAt: at(4) } });
  const b = st({ settings: { people: { p1: "Simón", p2: "María" }, updatedAt: at(2) } });
  eq(M(a, b).settings.people.p2, "Mari");
  eq(M(b, a).settings.people.p2, "Mari");
});

test("poda: tombstones de más de 90 días se eliminan; los recientes y los vivos no", () => {
  const s = st({ dishes: [
    dish("viejo", "a", 1, { deleted: true, updatedAt: "2026-06-01T00:00:00.000Z" }),
    dish("reciente", "b", 1, { deleted: true, updatedAt: "2026-11-20T00:00:00.000Z" }),
    dish("vivo", "c", 1, { updatedAt: "2026-01-01T00:00:00.000Z" })] });
  eq(M(s, st()).dishes.map(d => d.id), ["reciente", "vivo"]);
});

test("idempotencia: merge(a,a)=a y merge(merge(a,b),b)=merge(a,b)", () => {
  const a = st({ restaurants: [rest("r1", "A", 3)], visits: [visit("v1", 3)], dishes: [dish("d1", "x", 3), dish("d3", "z", 9, { deleted: true })] });
  const b = st({ restaurants: [rest("r1", "B", 4), rest("r2", "C", 2)], visits: [visit("v1", 2), visit("v2", 6)], dishes: [dish("d2", "y", 5)] });
  const canon = M(a, a);
  eq(canon, M(canon, canon));
  eq(M(a, a).visits, a.visits);
  const m = M(a, b);
  eq(M(m, b), m, "volver a fusionar lo remoto no cambia nada");
  eq(M(m, a), m, "volver a fusionar lo local no cambia nada");
  eq(M(m, m), m);
});

test("no modifica los argumentos", () => {
  const a = st({ visits: [visit("v1", 3)] }), b = st({ visits: [visit("v1", 4, { notas: "x" })] });
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  M(a, b);
  eq(JSON.stringify(a), sa); eq(JSON.stringify(b), sb);
});

test("dos móviles con los restaurantes precargados no los duplican", () => {
  const preset = () => st({ restaurants: [rest("preset-kfc", "KFC", 1), rest("preset-goiko", "Goiko", 1)] });
  eq(M(preset(), preset()).restaurants.length, 2);
});

test("la foto (fotoV) viaja con la visita: gana la versión más reciente, también al quitarla", () => {
  const a = st({ visits: [visit("v1", 3, { fotoV: "aaa" })] });
  const b = st({ visits: [visit("v1", 5, { fotoV: "bbb" })] });
  eq(M(a, b).visits[0].fotoV, "bbb");
  const quitada = st({ visits: [visit("v1", 7, { fotoV: null })] });
  eq(M(a, quitada).visits[0].fotoV, null);
});

// ---- Informe
const failed = results.filter(([, e]) => e);
const line = ([n, e]) => `${e ? "✗" : "✓"} ${n}${e ? "\n    " + e.message : ""}`;
if (typeof document !== "undefined") {
  document.body.innerHTML = `<h1>${failed.length ? "❌" : "✅"} merge.js · ${results.length - failed.length}/${results.length}</h1><pre style="font:15px/1.6 monospace;white-space:pre-wrap">${results.map(line).join("\n").replace(/</g, "&lt;")}</pre>`;
  document.title = (failed.length ? "FALLA" : "OK") + " merge.test";
} else {
  console.log(results.map(line).join("\n"));
  console.log(`\n${results.length - failed.length}/${results.length} tests correctos`);
  if (failed.length) process.exit(1);
}
