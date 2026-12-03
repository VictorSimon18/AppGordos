// Ajustes: personas, dispositivo, restaurantes (editar / archivar), sincronización y copia de seguridad.

import { getState, getDevice, setDevice } from "../state.js";
import { restaurants, saveRestaurant, newRestaurant, savePeople } from "../data.js";
import { esc, openSheet, closeSheet, toast } from "../ui.js";
import { syncCard, backupCard, mountSync } from "./sync-ui.js";

const COLORS = ["#ff5a1f", "#ffbc0d", "#e4002b", "#d62300", "#b5121b", "#006491", "#702082", "#00a651", "#2fb463", "#1a1a1a", "#8a5a2b", "#ec6fa5"];

export default {
  autoRefresh: false,
  render(root) {
    const { people } = getState().settings;
    const me = getDevice().me;
    const all = restaurants({ archived: true });
    root.innerHTML = `
      <h1>Ajustes</h1>
      <section class="card form">
        <h2>Personas</h2>
        <div class="field"><label for="p1">Persona 1</label><input class="input" id="p1" value="${esc(people.p1)}" maxlength="20"></div>
        <div class="field"><label for="p2">Persona 2</label><input class="input" id="p2" value="${esc(people.p2)}" maxlength="20"></div>
        <div class="field"><span class="lbl">Este dispositivo es de…</span>
          <div class="seg" id="me"><button type="button" data-v="p1" class="${me === "p1" ? "on" : ""}">${esc(people.p1)}</button><button type="button" data-v="p2" class="${me === "p2" ? "on" : ""}">${esc(people.p2)}</button></div>
          <p class="hint">Sirve para preseleccionar quién se come cada plato. Es propio de cada móvil y no se sincroniza.</p></div>
      </section>
      <section class="card">
        <div class="card-h"><h2>Restaurantes</h2><button class="btn small primary" type="button" id="r-add">+ Añadir</button></div>
        <div class="list">${all.map(r => `
          <div class="row"><span style="font-size:24px">${esc(r.emoji || "🍽️")}</span>
            <div class="grow"><div class="t">${esc(r.nombre)}</div><div class="small muted">${r.archived ? "Archivado" : ""}</div></div>
            <span class="sw" style="background:${esc(r.color)};cursor:default"></span>
            <button class="btn small" type="button" data-edit="${esc(r.id)}">Editar</button></div>`).join("")}</div>
      </section>
      ${syncCard()}
      ${backupCard()}`;
    mountSync(root);

    const bindName = k => root.querySelector("#" + k).addEventListener("change", e => {
      const v = e.target.value.trim() || (k === "p1" ? "Simón" : "María");
      e.target.value = v; savePeople({ [k]: v });
      root.querySelector(`#me [data-v=${k}]`).textContent = v;
    });
    bindName("p1"); bindName("p2");
    root.querySelector("#me").addEventListener("click", async e => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      await setDevice({ me: b.dataset.v });
      root.querySelectorAll("#me button").forEach(x => x.classList.toggle("on", x === b));
    });
    root.querySelector("#r-add").addEventListener("click", () => editRestaurant(null, root));
    root.addEventListener("click", e => { const b = e.target.closest("[data-edit]"); if (b) editRestaurant(b.dataset.edit, root); });
  }
};

function editRestaurant(id, root) {
  const r = id ? getState().restaurants.find(x => x.id === id) : { nombre: "", emoji: "🍔", color: COLORS[0], archived: false };
  let color = r.color;
  const sheet = openSheet(`
    <h2>${id ? "Editar restaurante" : "Nuevo restaurante"}</h2>
    <form class="form" novalidate>
      <div class="field"><label for="er-n">Nombre</label><input class="input" id="er-n" value="${esc(r.nombre)}" maxlength="40" required></div>
      <div class="field"><label for="er-e">Emoji / logo</label><input class="input" id="er-e" value="${esc(r.emoji)}" maxlength="4" style="max-width:100px;font-size:24px;text-align:center"></div>
      <div class="field"><span class="lbl">Color</span><div class="swatches" id="er-c">${COLORS.map(c => `<button type="button" class="sw ${c === color ? "on" : ""}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}</div></div>
      ${id ? `<label class="switch-row"><input type="checkbox" id="er-a" ${r.archived ? "checked" : ""}><span>Archivado (no sale en Inicio ni al crear visitas)</span></label>` : ""}
      <div class="btn-row"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`);
  sheet.querySelector("#er-c").addEventListener("click", e => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    color = b.dataset.c; sheet.querySelectorAll(".sw").forEach(x => x.classList.toggle("on", x === b));
  });
  sheet.querySelector("form").addEventListener("submit", e => {
    e.preventDefault();
    const nombre = sheet.querySelector("#er-n").value.trim();
    if (!nombre) return toast("Pon un nombre", { error: true });
    const data = { nombre, emoji: sheet.querySelector("#er-e").value.trim() || "🍽️", color, archived: !!sheet.querySelector("#er-a")?.checked };
    if (id) saveRestaurant({ id, ...data }); else newRestaurant(data);
    closeSheet(); toast("Guardado");
    window.dispatchEvent(new Event("ag:render"));
  });
}
