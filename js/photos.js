// Fotos de recuerdo (una por visita).
//
// Las fotos NO van dentro del estado (serían demasiado pesadas): cada una se guarda reducida en IndexedDB
// (clave "photo:<id de la visita>") y la visita solo lleva `fotoV`, un código que cambia cada vez que se
// cambia o quita la foto. Comparando `fotoV` con la versión guardada aquí se sabe si falta bajar la foto.
// sync.js sube y baja las fotos a un segundo Gist cifrado (un archivo por foto).

import { dbGet, dbSet, dbDelete, dbEntries } from "./db.js";
import { uuid } from "./ui.js";

const PREFIX = "photo:";
const PENDING = "photo-pending";   // { [visitId]: { op: "put" | "del", v } } pendiente de subir

export const newPhotoVersion = () => uuid().slice(0, 8);

/** Reduce una imagen a un JPEG de máx. 800 px (unos 60–100 KB) y devuelve un data URL */
export async function compressImage(file, max = 800, quality = 0.68) {
  let src, w, h, cleanup = () => {};
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
    w = src.width; h = src.height; cleanup = () => src.close?.();
  } catch {
    const url = URL.createObjectURL(file);
    src = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("No se pudo leer la imagen.")); i.src = url; });
    w = src.naturalWidth; h = src.naturalHeight; cleanup = () => URL.revokeObjectURL(url);
  }
  const k = Math.min(1, max / Math.max(w, h));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  cleanup();
  return c.toDataURL("image/jpeg", quality);
}

const pending = async () => (await dbGet(PENDING).catch(() => null)) || {};

/** Guarda la foto de una visita en este móvil y la deja pendiente de subir */
export async function putPhoto(visitId, data, v) {
  await dbSet(PREFIX + visitId, { v, data });
  await dbSet(PENDING, { ...await pending(), [visitId]: { op: "put", v } });
}
/** Quita la foto de una visita (aquí y, en la próxima sincronización, en la nube) */
export async function removePhoto(visitId) {
  await dbDelete(PREFIX + visitId);
  await dbSet(PENDING, { ...await pending(), [visitId]: { op: "del", v: null } });
}
/** Foto de una visita si la versión guardada aquí es la que dice la visita (`fotoV`); si no, null */
export async function getPhoto(visitId, fotoV) {
  const p = await dbGet(PREFIX + visitId).catch(() => null);
  return p && (!fotoV || p.v === fotoV) ? p.data : null;
}
export const localPhoto = visitId => dbGet(PREFIX + visitId).catch(() => null);
export const pendingPhotos = pending;
/** Marca como subidas las entradas procesadas (si no cambiaron mientras tanto) */
export async function donePending(done) {
  const cur = await pending();
  for (const [id, e] of Object.entries(done)) if (cur[id]?.v === e.v && cur[id]?.op === e.op) delete cur[id];
  await dbSet(PENDING, cur);
}
/** Guarda fotos que llegan de la nube (no quedan pendientes) */
export async function storeRemote(list) { for (const [id, p] of list) await dbSet(PREFIX + id, p); }
export const photoCount = async () => (await dbEntries(PREFIX)).length;
export async function allPhotos() { return Object.fromEntries((await dbEntries(PREFIX)).map(([k, p]) => [k.slice(PREFIX.length), p])); }

/** Borra las fotos locales de visitas que ya no existen o ya no tienen foto (sin tocar las pendientes de subir) */
export async function pruneOrphans(visits) {
  const keep = new Map(visits.filter(v => !v.deleted && v.fotoV).map(v => [v.id, v.fotoV]));
  const pend = await pending();
  for (const [k, p] of await dbEntries(PREFIX)) {
    const id = k.slice(PREFIX.length);
    if (pend[id]) continue;
    if (!keep.has(id)) await dbDelete(k);
  }
}

/** Importa fotos de una copia de seguridad: solo las que encajan con la versión actual de su visita y no están ya aquí */
export async function importPhotos(map, visits) {
  const pend = await pending();
  for (const v of visits) {
    const p = map?.[v.id];
    if (v.deleted || !v.fotoV || !p || p.v !== v.fotoV || (await localPhoto(v.id))?.v === p.v) continue;
    await dbSet(PREFIX + v.id, p);
    pend[v.id] = { op: "put", v: p.v };   // para que también llegue al otro móvil
  }
  await dbSet(PENDING, pend);
}
