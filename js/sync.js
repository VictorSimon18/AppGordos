// Sincronización cifrada entre los dos móviles usando un Gist secreto de GitHub.
//
// - Los datos se cifran EN EL DISPOSITIVO (AES-256-GCM, clave derivada de la contraseña con PBKDF2)
//   antes de subirse. GitHub solo guarda texto ilegible.
// - El token y la contraseña se guardan aparte, solo en este dispositivo (nunca se suben
//   ni se incluyen en las copias de seguridad).
// - Cada subida lleva un número de versión (rev). Si en la nube hay una versión más nueva y aquí hay
//   cambios sin subir, NO se pregunta nada: se descifra lo remoto, se fusiona registro a registro
//   (merge.js) y se sube el resultado con rev+1.
// - Cada subida lleva además un `nonce` aleatorio. Si dos móviles suben a la vez con el mismo rev,
//   el segundo en llegar pisa al primero; el primero lo detecta en la siguiente comprobación (el nonce
//   de la nube no es el suyo) y vuelve a fusionar, así que ningún cambio se pierde.

import { dbGet, dbSet, dbDelete } from "./db.js";
import { getState, replaceState, onLocalChange } from "./state.js";
import { mergeStates } from "./merge.js";
import { ago } from "./ui.js";
import { pendingPhotos, localPhoto, donePending, storeRemote, pruneOrphans } from "./photos.js";

const API = "https://api.github.com";
const FILE = "appgordos.sync.json";
const APP = "appgordos";
const GIST_DESC = "AppGordos · datos cifrados (no editar)";
const CFG_KEY = "sync-config";
const ITERATIONS = 310000;
const PUSH_DELAY = 4000;

let cfg = null;          // { token, pass, gistId, salt, baseRev, baseNonce, dirty, lastSyncAt, device }
let key = null;          // CryptoKey en memoria
let status = { state: "off", msg: "" };
let busy = null;
let pushTimer = null;
let applyingRemote = false;
let localSeq = 0;
const listeners = new Set();

export class SyncError extends Error {}

// ---------- Estado visible
export const onSyncStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const setStatus = (state, msg = "") => { status = { state, msg }; listeners.forEach(fn => fn(status)); };
export const getSyncStatus = () => status;
export const syncConfigured = () => !!cfg;
export const syncInfo = () => cfg ? { gistId: cfg.gistId, lastSyncAt: cfg.lastSyncAt, rev: cfg.baseRev, device: cfg.device, dirty: cfg.dirty } : null;

export function statusText() {
  if (!cfg) return "Sincronización desactivada";
  switch (status.state) {
    case "syncing": return "Sincronizando…";
    case "offline": return cfg.dirty ? "Sin conexión · cambios pendientes" : "Sin conexión";
    case "error": return `Error: ${status.msg}`;
    default: return cfg.lastSyncAt ? `Sincronizado ${ago(cfg.lastSyncAt)}` : "Pendiente de sincronizar";
  }
}

// ---------- Utilidades de bytes y cifrado
const enc = new TextEncoder(), dec = new TextDecoder();
function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
const canGzip = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

async function deriveKey(pass, saltB64) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(saltB64), iterations: ITERATIONS, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function seal(k, obj) {
  let bytes = enc.encode(JSON.stringify(obj));
  const z = canGzip ? "gzip" : null;
  if (z) bytes = await pipe(bytes, new CompressionStream("gzip"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, bytes));
  return { iv: b64(iv), z, data: b64(ct) };
}

async function unseal(k, env) {
  let bytes;
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, k, unb64(env.data))); }
  catch { throw new SyncError("La contraseña no coincide con la de los datos de la nube."); }
  if (env.z === "gzip") {
    if (!canGzip) throw new SyncError("Este navegador no puede descomprimir los datos. Actualízalo.");
    bytes = await pipe(bytes, new DecompressionStream("gzip"));
  }
  return JSON.parse(dec.decode(bytes));
}

// ---------- GitHub
async function gh(token, path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method, cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch { throw new SyncError("No se pudo conectar con GitHub. Revisa la conexión."); }
  if (res.status === 401) throw new SyncError("El token no es válido o ha caducado.");
  if (res.status === 403 || res.status === 404) {
    const txt = await res.text().catch(() => "");
    if (/rate limit/i.test(txt)) throw new SyncError("GitHub ha limitado las peticiones. Prueba en unos minutos.");
    throw new SyncError(res.status === 404 ? "No se encuentra el archivo de sincronización en GitHub." : "El token no tiene permiso para Gists.");
  }
  if (!res.ok) throw new SyncError(`GitHub respondió con un error (${res.status}).`);
  return res.json();
}

const fileText = async f => f.truncated ? (await fetch(f.raw_url, { cache: "no-store" })).text() : f.content;

/** Lee el Gist y devuelve el sobre cifrado (o null si no tiene el archivo de la app) */
async function readGist(token, gistId) {
  const g = await gh(token, `/gists/${gistId}`);
  const f = g.files?.[FILE];
  if (!f) return null;
  const env = JSON.parse(await fileText(f));
  if (env.app !== APP) throw new SyncError("El archivo de GitHub no es de AppGordos.");
  return env;
}

/** Busca entre los Gists de la cuenta el de la app (hasta 5 páginas de 100) */
async function findGist(token) {
  for (let page = 1; page <= 5; page++) {
    const list = await gh(token, `/gists?per_page=100&page=${page}`);
    const found = list.find(g => g.files?.[FILE]);
    if (found) return found;
    if (list.length < 100) return null;
  }
  return null;
}

const deviceName = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Móvil Android" : /Windows/.test(navigator.userAgent) ? "Ordenador (Windows)" : "Ordenador";
const randomNonce = () => b64(crypto.getRandomValues(new Uint8Array(9)));
const saveCfg = () => dbSet(CFG_KEY, cfg);

async function writeGist(rev) {
  const seq = localSeq;
  const nonce = randomNonce();
  const sealed = await seal(key, getState());
  const env = { app: APP, format: 1, rev, nonce, updatedAt: new Date().toISOString(), device: cfg.device, salt: cfg.salt, ...sealed };
  await gh(cfg.token, `/gists/${cfg.gistId}`, { method: "PATCH", body: { files: { [FILE]: { content: JSON.stringify(env) } } } });
  cfg.baseRev = rev;
  cfg.baseNonce = nonce;
  if (localSeq === seq) cfg.dirty = false;   // si hubo cambios durante la subida, quedan pendientes
  cfg.lastSyncAt = new Date().toISOString();
  await saveCfg();
}

/** Aplica al estado local lo que llega de la nube (sin contarlo como cambio local) */
async function applyRemote(next) {
  applyingRemote = true;
  try { await replaceState(next); } finally { applyingRemote = false; }
}

/** Nube más nueva y sin cambios locales: se adopta tal cual */
async function pull(env, data = null) {
  data ||= await unseal(key, env);
  await applyRemote(data);
  cfg.baseRev = env.rev;
  cfg.baseNonce = env.nonce;
  cfg.dirty = false;
  cfg.lastSyncAt = new Date().toISOString();
  await saveCfg();
}

/** Hay cambios aquí y en la nube: se fusionan registro a registro y se sube el resultado (rev+1) */
async function mergeAndPush(env) {
  const remoteData = await unseal(key, env);
  await applyRemote(mergeStates(getState(), remoteData));   // sin await entre leer y sustituir: no se pisan ediciones en curso
  cfg.baseRev = env.rev;
  cfg.baseNonce = env.nonce;
  cfg.dirty = true;
  await writeGist(env.rev + 1);
}

// ---------- Fotos de recuerdo: en un segundo Gist secreto, un archivo cifrado por foto («foto-<id visita>.json»).
// La sincronización normal no las descarga: solo se suben las que cambian aquí y solo se bajan las que una visita
// dice tener (`fotoV`) y que este móvil aún no tiene. Los errores de fotos no impiden sincronizar los datos.
// Límite: un Gist admite unos 300 archivos, es decir, unas 300 fotos.
const PHOTO_PREFIX = "foto-";
const PHOTO_DESC = "AppGordos · fotos cifradas (no editar)";
let upMsg = "", dlMsg = "";
export const photoSyncError = () => upMsg || dlMsg;

/** Id del Gist de fotos: el guardado, o se busca en la cuenta (lo habrá creado el otro móvil), o se crea */
async function photoGist(create) {
  if (cfg.photoGistId) return cfg.photoGistId;
  let gid = null;
  for (let page = 1; page <= 5 && !gid; page++) {
    const list = await gh(cfg.token, `/gists?per_page=100&page=${page}`);
    gid = list.find(g => g.description === PHOTO_DESC)?.id || null;
    if (list.length < 100) break;
  }
  if (!gid && create) {
    const g = await gh(cfg.token, "/gists", { method: "POST", body: { description: PHOTO_DESC, public: false,
      files: { "leeme.txt": { content: "Fotos de AppGordos, cifradas con vuestra contraseña. No edites este Gist." } } } });
    gid = g.id;
  }
  if (gid) { cfg.photoGistId = gid; await saveCfg(); }
  return gid;
}

async function uploadPhotos() {
  try {
    upMsg = "";
    const pend = await pendingPhotos();
    const ids = Object.keys(pend);
    if (!ids.length) return;
    const gid = await photoGist(true);
    const files = {};
    for (const id of ids) {
      const name = `${PHOTO_PREFIX}${id}.json`;
      if (pend[id].op === "del") { files[name] = null; continue; }
      const p = await localPhoto(id);
      files[name] = p ? { content: JSON.stringify({ app: "appgordos-foto", ...(await seal(key, p)) }) } : null;
    }
    try { await gh(cfg.token, `/gists/${gid}`, { method: "PATCH", body: { files } }); }
    catch (e) {
      // borrar un archivo que nunca llegó a subirse da error: se reintenta solo con los que tienen contenido
      const withContent = Object.fromEntries(Object.entries(files).filter(([, v]) => v));
      if (!Object.keys(withContent).length) { if (!(e instanceof SyncError)) throw e; }
      else await gh(cfg.token, `/gists/${gid}`, { method: "PATCH", body: { files: withContent } });
    }
    await donePending(pend);
  } catch (e) { console.error(e); upMsg = e instanceof SyncError ? e.message : "No se pudieron subir las fotos"; }
}

async function downloadPhotos(force) {
  try {
    const visits = getState().visits;
    await pruneOrphans(visits);
    const want = [];
    for (const v of visits) if (!v.deleted && v.fotoV && (await localPhoto(v.id))?.v !== v.fotoV) want.push(v);
    if (!want.length) { dlMsg = ""; return; }
    const missing = n => `${n === 1 ? "Falta 1 foto" : `Faltan ${n} fotos`} del otro móvil: aún no se ha${n === 1 ? "" : "n"} subido. Abre allí la app.`;
    const gid = await photoGist(false);
    if (!gid) { dlMsg = missing(want.length); return; }
    // solo se descarga si el Gist de fotos ha cambiado desde el último intento (o si lo pides tú)
    const [last] = await gh(cfg.token, `/gists/${gid}/commits?per_page=1`);
    const ver = last?.version || "";
    if (!force && ver && ver === cfg.photoSeenVersion) { dlMsg = missing(want.length); return; }
    const g = await gh(cfg.token, `/gists/${gid}`);
    const got = [];
    for (const v of want) {
      const f = g.files?.[`${PHOTO_PREFIX}${v.id}.json`];
      if (!f) continue;
      const p = await unseal(key, JSON.parse(await fileText(f)));
      if (p?.v === v.fotoV) got.push([v.id, p]);
    }
    if (got.length) await storeRemote(got);
    cfg.photoSeenVersion = ver;
    await saveCfg();
    dlMsg = want.length - got.length ? missing(want.length - got.length) : "";
    if (got.length) window.dispatchEvent(new Event("ag:photos"));
  } catch (e) { console.error(e); dlMsg = e instanceof SyncError ? e.message : "No se pudieron bajar las fotos"; }
}

// ---------- API pública

/** Carga la configuración guardada y sincroniza. Se llama al arrancar la app. */
export async function initSync() {
  onLocalChange(noteLocalChange);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); });
  addEventListener("online", () => syncNow());
  setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, 120000);
  setInterval(() => listeners.forEach(fn => fn(status)), 30000); // refresca el "hace X min"

  cfg = (await dbGet(CFG_KEY).catch(() => null)) || null;
  if (!cfg) { setStatus("off"); return; }
  try { key = await deriveKey(cfg.pass, cfg.salt); }
  catch { setStatus("error", "No se pudo preparar el cifrado"); return; }
  setStatus("ok");
  syncNow();
}

/** Avisar de un cambio local (se engancha a state.js: se llama en cada cambio de datos) */
function noteLocalChange() {
  if (!cfg || applyingRemote) return;
  localSeq++;
  if (!cfg.dirty) { cfg.dirty = true; saveCfg().catch(() => {}); }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(), PUSH_DELAY);
}

/** Sincroniza ahora: sube, baja o fusiona según el caso */
export function syncNow({ force = false } = {}) {
  if (!cfg || !key) return Promise.resolve();
  if (busy) return busy;
  if (!navigator.onLine) { setStatus("offline"); return Promise.resolve(); }
  busy = (async () => {
    setStatus("syncing");
    try {
      // fotos primero: cuando el otro móvil vea la visita, su foto ya estará en GitHub
      await uploadPhotos();
      const remote = await readGist(cfg.token, cfg.gistId);
      if (!remote) throw new SyncError("No se encuentra el archivo de sincronización en GitHub.");
      const sameRev = remote.rev === cfg.baseRev;
      const stolen = sameRev && (remote.nonce || null) !== (cfg.baseNonce || null);   // otro móvil subió a la vez y nos pisó
      if (sameRev && !stolen) {
        if (cfg.dirty) await writeGist(remote.rev + 1);
        else { cfg.lastSyncAt = new Date().toISOString(); await saveCfg(); }
      } else if (remote.rev > cfg.baseRev && !cfg.dirty && !stolen) {
        await pull(remote);
      } else {
        await mergeAndPush(remote);   // hay cambios en los dos lados (o la nube se quedó atrás): fusión automática
      }
      await downloadPhotos(force);
      setStatus("ok");
    } catch (e) {
      console.error(e);
      setStatus(navigator.onLine ? "error" : "offline", e instanceof SyncError ? e.message : "Fallo inesperado al sincronizar");
    } finally { busy = null; }
  })();
  return busy;
}

/**
 * Configura la sincronización en este dispositivo.
 * Si ya existe el archivo en GitHub (lo creó el otro móvil), comprueba la contraseña y FUSIONA lo que haya aquí
 * con lo de la nube; si no existe, lo crea con los datos de aquí. Devuelve "created" | "linked".
 */
export async function connect(token, pass) {
  token = token.trim();
  if (!token) throw new SyncError("Pega el token de GitHub.");
  if (pass.length < 8) throw new SyncError("La contraseña debe tener al menos 8 caracteres.");
  const found = await findGist(token);
  const device = deviceName();

  if (!found) {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    key = await deriveKey(pass, salt);
    const gist = await gh(token, "/gists", { method: "POST", body: { description: GIST_DESC, public: false, files: { [FILE]: { content: JSON.stringify({ app: APP, format: 1, rev: 0 }) } } } });
    cfg = { token, pass, gistId: gist.id, salt, baseRev: 0, baseNonce: null, dirty: true, lastSyncAt: null, device };
    await writeGist(1);
    setStatus("ok");
    return "created";
  }

  const remote = await readGist(token, found.id);
  if (!remote?.salt) throw new SyncError("El archivo de GitHub está incompleto. Bórralo en gist.github.com y vuelve a intentarlo.");
  const k = await deriveKey(pass, remote.salt);
  const data = await unseal(k, remote);           // falla si la contraseña no es la correcta
  key = k;
  cfg = { token, pass, gistId: found.id, salt: remote.salt, baseRev: remote.rev, baseNonce: remote.nonce || null, dirty: true, lastSyncAt: null, device };
  await saveCfg();
  await applyRemote(mergeStates(getState(), data));   // lo de este móvil y lo de la nube, juntos
  await syncNow();                                     // sube la fusión
  return "linked";
}

/** Desconecta este dispositivo (los datos de aquí y los de GitHub se mantienen) */
export async function disconnect() {
  clearTimeout(pushTimer);
  cfg = null; key = null;
  await dbDelete(CFG_KEY);
  setStatus("off");
}
