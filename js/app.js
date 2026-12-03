// Arranque de la app y enrutado por hash (#/, #/r/<id>, #/visita/<id|nueva>, #/ranking, #/stats, #/ajustes).

import { loadState, loadDevice, subscribe, flush } from "./state.js";
import { requestPersistence } from "./db.js";
import inicio from "./views/inicio.js";
import detalle from "./views/detalle.js";
import ranking from "./views/ranking.js";
import stats from "./views/stats.js";
import visita from "./views/visita.js";
import ajustes from "./views/ajustes.js";
import { initSync, onSyncStatus } from "./sync.js";
import { paintSyncStatus } from "./views/sync-ui.js";

const ROUTES = [
  [/^\/?$/, "inicio", inicio],
  [/^\/r\/([^/]+)$/, "inicio", detalle],
  [/^\/visita\/([^/]+)$/, "visita", visita],
  [/^\/ranking$/, "ranking", ranking],
  [/^\/stats$/, "stats", stats],
  [/^\/ajustes$/, "ajustes", ajustes]
];
const view = document.getElementById("view");
let active = null;

function route() {
  const [path, query = ""] = (location.hash.replace(/^#/, "") || "/").split("?");
  for (const [re, tab, mod] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    active = mod;
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === tab));
    view.replaceChildren();
    view.onclick = null;
    mod.render(view, m.slice(1).map(decodeURIComponent), new URLSearchParams(query));
    scrollTo(0, 0);
    return;
  }
  location.hash = "#/";
}

let raf = 0;
subscribe(() => {
  if (!active || active.autoRefresh === false) return;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => active.refresh ? active.refresh(view) : route());
});
addEventListener("hashchange", route);
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
addEventListener("ag:render", route);
addEventListener("ag:photos", () => { if (active && active.autoRefresh !== false) route(); });

(async function init() {
  await Promise.all([loadState(), loadDevice()]);
  requestPersistence();
  route();
  onSyncStatus(paintSyncStatus);
  initSync().then(paintSyncStatus);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
})();
