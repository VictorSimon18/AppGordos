// Estado de la app: estructura de datos, carga, guardado y migraciones.
//
// Todos los registros (restaurantes, visitas, platos) llevan `id` y `updatedAt`, y los borrados son
// lógicos (`deleted: true`), para poder fusionar los datos de dos dispositivos (ver merge.js).

import { dbGet, dbSet } from "./db.js";

export const SCHEMA_VERSION = 2;
const KEY = "state";
const DEVICE_KEY = "device";

// Los restaurantes precargados tienen id fijo y fecha fija: así, dos móviles que arrancan por separado
// no duplican los diez restaurantes al sincronizar (son el mismo registro), y cualquier edición posterior gana.
const PRESET_AT = "2026-01-01T00:00:00.000Z";
export const PRESETS = [
  ["mcdonalds", "McDonald's", "#ffbc0d", "🍟"], ["kfc", "KFC", "#e4002b", "🍗"], ["burgerking", "Burger King", "#d62300", "🍔"],
  ["telepizza", "Telepizza", "#e2001a", "🍕"], ["dominos", "Domino's", "#006491", "🍕"], ["fiveguys", "Five Guys", "#e31b23", "🥓"],
  ["fosters", "Foster's Hollywood", "#b5121b", "🥩"], ["goiko", "Goiko", "#1a1a1a", "🍔"], ["tacobell", "Taco Bell", "#702082", "🌮"],
  ["pans", "Pans & Company", "#00a651", "🥪"], ["popeyes", "Popeyes", "#f26b21", "🍗"]
];

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    settings: { people: { p1: "Simón", p2: "María" }, updatedAt: PRESET_AT },
    restaurants: PRESETS.map(([k, nombre, color, emoji]) => ({ id: `preset-${k}`, nombre, color, emoji, archived: false, updatedAt: PRESET_AT, deleted: false })),
    visits: [],      // { id, restauranteId, fecha, tipo, precioTotal, notas, updatedAt, deleted }
    dishes: []       // { id, visitaId, nombre, quien: "p1"|"p2", valoracion, comentario, updatedAt, deleted }
  };
}

function fillDefaults(target, defaults) {
  for (const [k, v] of Object.entries(defaults)) {
    if (target[k] === undefined) target[k] = structuredClone(v);
    else if (v && typeof v === "object" && !Array.isArray(v) && typeof target[k] === "object") fillDefaults(target[k], v);
  }
  return target;
}

const presetRecord = ([k, nombre, color, emoji]) => ({ id: `preset-${k}`, nombre, color, emoji, archived: false, updatedAt: PRESET_AT, deleted: false });
const migrations = {
  // v2: nuevo restaurante precargado, Popeyes (mismo id y fecha en todos los móviles: no se duplica al fusionar)
  2: s => {
    const p = PRESETS.find(x => x[0] === "popeyes");
    if (!s.restaurants.some(r => r.id === `preset-${p[0]}`)) s.restaurants.push(presetRecord(p));
    return s;
  }
};

export function migrate(data) {
  let s = data;
  for (let v = (s.version || 1) + 1; v <= SCHEMA_VERSION; v++) {
    if (migrations[v]) s = migrations[v](s);
    s.version = v;
  }
  return fillDefaults(s, defaultState());
}

// ---- Almacén en memoria con suscriptores
let state = null;
const listeners = new Set();
const changeHooks = new Set();   // solo cambios hechos aquí (los usa la sincronización)
let saveTimer = null;

export async function loadState() {
  let stored = null;
  try { stored = await dbGet(KEY); } catch (e) { console.error("No se pudo leer IndexedDB", e); }
  state = stored ? migrate(stored) : defaultState();
  if (!stored) await persist();
  return state;
}

export const getState = () => state;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function onLocalChange(fn) { changeHooks.add(fn); return () => changeHooks.delete(fn); }

/** Modifica el estado y lo guarda. Uso: update(s => { s.settings.people.p1 = "X"; }) */
export function update(mutator) {
  mutator(state);
  listeners.forEach(fn => fn(state));
  changeHooks.forEach(fn => fn());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist().catch(console.error), 150);
}

/** Sustituye el estado entero. Por defecto es lo que llega de la nube (no cuenta como cambio local);
 *  con { local: true } (importar una copia) sí, para que se suba en la próxima sincronización. */
export async function replaceState(next, { local = false } = {}) {
  state = migrate(next);
  await persist();
  listeners.forEach(fn => fn(state));
  if (local) changeHooks.forEach(fn => fn());
}

export async function persist() {
  clearTimeout(saveTimer);
  saveTimer = null;
  await dbSet(KEY, state);
}

export function flush() { if (saveTimer) persist().catch(console.error); }

// ---- Configuración de ESTE dispositivo (quién soy). No se sincroniza ni va en las copias.
let device = { me: "p1" };
export async function loadDevice() {
  const d = await dbGet(DEVICE_KEY).catch(() => null);
  if (d) device = d;
  return device;
}
export const getDevice = () => device;
export async function setDevice(patch) { device = { ...device, ...patch }; await dbSet(DEVICE_KEY, device); }
export const personName = slot => state.settings.people[slot] || slot;
