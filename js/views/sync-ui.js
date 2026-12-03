// Interfaz de la sincronización y de la copia de seguridad: tarjetas de Ajustes y configuración paso a paso.

import { openSheet, closeSheet, toast, confirmSheet, esc } from "../ui.js";
import { connect, disconnect, syncNow, syncConfigured, syncInfo, statusText, getSyncStatus, photoSyncError } from "../sync.js";
import { photoCount, pendingPhotos } from "../photos.js";
import { getState } from "../state.js";
import { exportBackup, readBackupFile, applyBackup } from "../backup.js";

const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=gist&description=AppGordos";
const revText = info => `${info.rev}${info.dirty ? " · cambios pendientes" : ""}`;

const SECOND_DEVICE = `
  <ol class="steps">
    <li>Instala la app en el otro móvil (en el iPhone: Safari → Compartir → <b>Añadir a pantalla de inicio</b>) y ábrela.</li>
    <li>Ve a <b>Ajustes → Sincronización → Configurar</b>.</li>
    <li>Usa <b>el mismo token</b> que en este móvil (guárdalo en tu gestor de contraseñas o en una nota segura; si lo has perdido, crea uno nuevo en la misma cuenta de GitHub con permiso <code>gist</code>) y <b>la misma contraseña de cifrado</b>.</li>
    <li>Pulsa <b>Conectar</b>. La app encontrará los datos de la nube y los fusionará con lo que haya en ese móvil: no se pierde nada.</li>
  </ol>`;

// ---------- Tarjeta de sincronización
export function syncCard() {
  const info = syncInfo();
  if (!info) return `
    <section class="card" id="sync-card">
      <h2>Sincronización entre móviles</h2>
      <p class="hint" style="margin:8px 0 12px">Para tener los mismos datos los dos. Se guardan <b>cifrados</b> con una contraseña que solo vosotros conocéis, en un Gist secreto de GitHub: GitHub solo ve datos ilegibles. Los dos usáis el mismo token y la misma contraseña.</p>
      <button class="btn primary" type="button" id="sync-setup" style="width:100%">Configurar sincronización</button>
      <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">¿Cómo se configura el segundo móvil?</summary>${SECOND_DEVICE}</details>
    </section>`;
  const st = getSyncStatus().state;
  return `
    <section class="card" id="sync-card">
      <h2>Sincronización entre móviles</h2>
      <div class="list" style="margin-top:6px">
        <div class="row"><span class="grow">Estado</span><b id="sync-status" class="sync-st ${st}">${esc(statusText())}</b></div>
        <div class="row"><span class="grow">Este dispositivo</span><span>${esc(info.device)}</span></div>
        <div class="row"><span class="grow">Versión</span><span class="num" id="sync-rev">${esc(revText(info))}</span></div>
        <div class="row"><span class="grow">Fotos</span><span class="num" id="sync-photos">…</span></div>
        <div class="row"><span class="grow">Archivo en GitHub</span><a href="https://gist.github.com/${esc(info.gistId)}" target="_blank" rel="noopener">Ver Gist</a></div>
      </div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" type="button" id="sync-now">Sincronizar ahora</button>
        <button class="btn danger" type="button" id="sync-off">Desconectar</button>
      </div>
      <p class="hint" id="sync-photos-err" style="color:#b9770e;margin-top:8px" hidden></p>
      <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Configurar el otro móvil</summary>${SECOND_DEVICE}</details>
    </section>`;
}

export function backupCard() {
  return `
    <section class="card">
      <h2>Copia de seguridad</h2>
      <p class="hint" style="margin:8px 0 12px">Guarda todos los datos en un archivo .json (sin token ni contraseña). Al importar, se <b>fusiona</b> con lo que ya hay: cada registro se queda con su versión más reciente y no se borra nada.</p>
      <div class="btn-row"><button class="btn" type="button" id="bk-export">Exportar copia</button><button class="btn" type="button" id="bk-import">Importar copia</button></div>
      <input type="file" id="bk-file" accept="application/json,.json" hidden>
    </section>`;
}

async function paintPhotoLine(root) {
  const el = root.querySelector("#sync-photos"); if (!el) return;
  const withPhoto = getState().visits.filter(v => !v.deleted && v.fotoV).length;
  const [here, pend] = [await photoCount(), Object.keys(await pendingPhotos()).length];
  el.textContent = `${Math.min(here, withPhoto)} de ${withPhoto} aquí${pend ? ` · ${pend} por subir` : ""}`;
  const err = root.querySelector("#sync-photos-err"), msg = photoSyncError();
  if (err) { err.textContent = msg; err.hidden = !msg; }
}

export function mountSync(root) {
  paintPhotoLine(root);
  root.querySelector("#sync-setup")?.addEventListener("click", openSetup);
  root.querySelector("#sync-now")?.addEventListener("click", async () => {
    await syncNow({ force: true });
    const s = getSyncStatus(), perr = photoSyncError();
    toast(s.state === "error" ? s.msg : perr || "Sincronizado", { error: s.state === "error" || !!perr, ms: perr ? 5000 : 3200 });
    window.dispatchEvent(new Event("ag:render"));
  });
  root.querySelector("#sync-off")?.addEventListener("click", async () => {
    if (!await confirmSheet({ title: "¿Desconectar este móvil?", text: "Dejará de sincronizarse. Tus datos se quedan aquí y en GitHub; puedes volver a conectarlo cuando quieras.", ok: "Desconectar", danger: true })) return;
    await disconnect();
    toast("Sincronización desconectada");
    window.dispatchEvent(new Event("ag:render"));
  });

  root.querySelector("#bk-export")?.addEventListener("click", async () => {
    const r = await exportBackup();
    if (r !== "cancelled") toast(r === "shared" ? "Copia lista para guardar" : "Copia descargada");
  });
  const file = root.querySelector("#bk-file");
  root.querySelector("#bk-import")?.addEventListener("click", () => file.click());
  file?.addEventListener("change", async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    try {
      const parsed = await readBackupFile(f);
      const n = ["restaurants", "visits", "dishes"].map(k => (parsed.data[k] || []).filter(x => !x.deleted).length);
      if (!await confirmSheet({ title: "¿Importar esta copia?", text: `Contiene ${n[0]} restaurantes, ${n[1]} visitas y ${n[2]} platos. Se fusionará con lo que hay ahora.`, ok: "Importar" })) return;
      await applyBackup(parsed);
      toast("Copia importada");
      window.dispatchEvent(new Event("ag:render"));
    } catch (e) { toast(e.message || "No se pudo importar", { error: true, ms: 4500 }); }
  });
}

/** Actualiza el texto de estado en Ajustes y el indicador discreto de la cabecera */
export function paintSyncStatus() {
  const st = getSyncStatus().state, txt = statusText();
  const a = document.getElementById("sync-status");
  if (a) { a.textContent = txt; a.className = `sync-st ${st}`; }
  const r = document.getElementById("sync-rev"), info = syncInfo();
  if (r && info) r.textContent = revText(info);
  const pill = document.getElementById("sync-pill");
  if (pill) {
    pill.hidden = !syncConfigured();
    pill.className = `sync-pill ${st}`;
    pill.title = txt;
    pill.innerHTML = `<i></i>${st === "syncing" ? "Sincronizando" : st === "error" ? "Error" : st === "offline" ? "Sin conexión" : "Sincronizado"}`;
  }
}

// ---------- Configuración paso a paso
function openSetup() {
  const sheet = openSheet(`
    <h2>Configurar sincronización</h2>
    <ol class="steps">
      <li><b>Crea un token en GitHub</b> (solo una vez, para los dos móviles). Abre <a href="${TOKEN_URL}" target="_blank" rel="noopener">este enlace</a> con la sesión de GitHub iniciada: ya viene marcado solo el permiso <b>gist</b>. En «Expiration» elige <b>No expiration</b> (o la fecha que prefieras), baja y pulsa <b>Generate token</b>. Copia el código que empieza por <code>ghp_</code>.</li>
      <li><b>Pégalo aquí</b> y elige una <b>contraseña de cifrado</b>. En el otro móvil usaréis <b>el mismo token y la misma contraseña</b>.</li>
    </ol>
    <form class="form" id="sync-form" novalidate>
      <div class="field"><label for="sy-token">Token de GitHub</label><input class="input" id="sy-token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ghp_…"></div>
      <div class="field"><label for="sy-pass">Contraseña de cifrado (mínimo 8 caracteres)</label><input class="input" id="sy-pass" type="password" autocomplete="new-password"></div>
      <label class="switch-row"><input type="checkbox" id="sy-show"><span>Mostrar contraseña</span></label>
      <p class="hint"><b>Apuntadla en un lugar seguro.</b> Si la olvidáis, los datos de GitHub no se pueden descifrar (los de vuestros móviles y las copias siguen intactos).</p>
      <div class="btn-row"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="submit" id="sy-go">Conectar</button></div>
    </form>`);
  const form = sheet.querySelector("#sync-form");
  form.querySelector("#sy-show").addEventListener("change", e => { form.querySelector("#sy-pass").type = e.target.checked ? "text" : "password"; });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = form.querySelector("#sy-go");
    btn.disabled = true; btn.textContent = "Conectando…";
    try {
      const r = await connect(form.querySelector("#sy-token").value, form.querySelector("#sy-pass").value);
      closeSheet();
      toast(r === "created" ? "Sincronización activada: los datos ya están en GitHub, cifrados" : "Conectado: datos de la nube fusionados con los de este móvil", { ms: 4200 });
      window.dispatchEvent(new Event("ag:render"));
    } catch (err) {
      toast(err.message || "No se pudo conectar", { error: true, ms: 4500 });
      btn.disabled = false; btn.textContent = "Conectar";
    }
  });
}
