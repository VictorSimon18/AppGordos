// Service worker: guarda la app en caché para que funcione sin conexión.
// IMPORTANTE: sube VERSION cada vez que publiques cambios, para que los móviles descarguen la nueva versión.

const VERSION = "v1.2.1";
const CACHE = `appgordos-${VERSION}`;

const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "fonts/nunito-latin.woff2",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "js/app.js",
  "js/db.js",
  "js/state.js",
  "js/data.js",
  "js/ui.js",
  "js/merge.js",
  "js/sync.js",
  "js/backup.js",
  "js/photos.js",
  "js/views/inicio.js",
  "js/views/visita.js",
  "js/views/detalle.js",
  "js/views/ranking.js",
  "js/views/stats.js",
  "js/views/ajustes.js",
  "js/views/sync-ui.js"
];

self.addEventListener("install", event => {
  // cache: "reload" evita copiar archivos viejos de la caché HTTP del navegador
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("appgordos-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Primero la red (para tener siempre la última versión) y, sin conexión, la copia guardada.
// Si la red tarda más de 3 s, se usa la copia para no dejar la app en blanco.
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  event.respondWith(networkFirst(event, req));
});

async function networkFirst(event, req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req, { cache: "no-cache" }).then(res => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const timeout = new Promise(resolve => setTimeout(resolve, 3000));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch { /* sin conexión */ }
  const hit = await cache.match(req, { ignoreSearch: true }) ||
    (req.mode === "navigate" ? await cache.match("index.html") : null);
  if (hit) return hit;
  return network.catch(() => Response.error());
}
