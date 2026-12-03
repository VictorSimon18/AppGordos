// Nueva / editar visita: restaurante, fecha, comida o cena, precio y notas.

import { restaurants, restaurantById, visitById, saveVisit, deleteVisit, dishes as dishesOf, dishNameSuggestions } from "../data.js";
import { getDevice, getState } from "../state.js";
import { esc, todayISO, toast, confirmSheet, confetti, starPicker, uuid } from "../ui.js";
import { compressImage, putPhoto, removePhoto, getPhoto, newPhotoVersion } from "../photos.js";

export default {
  autoRefresh: false,   // no se repinta mientras se escribe (aunque lleguen datos de la nube)
  render(root, [id], query) {
    const editing = id !== "nueva" ? visitById(id) : null;
    if (id !== "nueva" && !editing) { root.innerHTML = `<div class="empty-state"><span class="big">🤷</span>Esa visita ya no existe.<p><a class="btn" href="#/">Volver</a></p></div>`; return; }
    const rs = restaurants({ archived: true }).filter(r => !r.archived || r.id === editing?.restauranteId);
    const v = editing || { restauranteId: query.get("r") || "", fecha: todayISO(), tipo: new Date().getHours() < 17 ? "comida" : "cena", precioTotal: null, notas: "" };

    root.innerHTML = `
      <div class="page-h"><h1>${editing ? "Editar visita" : "Nueva visita"}</h1><a class="back" href="${editing ? `#/r/${esc(v.restauranteId)}` : "#/"}">Cancelar</a></div>
      <form class="card form" id="vform" novalidate>
        <div class="field"><label for="v-r">Restaurante</label>
          <select class="input" id="v-r" required><option value="">Elige uno…</option>${rs.map(r => `<option value="${esc(r.id)}" ${r.id === v.restauranteId ? "selected" : ""}>${esc(r.emoji || "")} ${esc(r.nombre)}</option>`).join("")}</select></div>
        <div class="field"><label for="v-f">Fecha</label><input class="input" id="v-f" type="date" value="${esc(v.fecha)}" max="2100-01-01" required></div>
        <div class="field"><span class="lbl">¿Comida o cena?</span>
          <div class="seg" id="v-tipo"><button type="button" data-v="comida" class="${v.tipo === "comida" ? "on" : ""}">☀️ Comida</button><button type="button" data-v="cena" class="${v.tipo === "cena" ? "on" : ""}">🌙 Cena</button></div></div>
        <div class="field"><label for="v-p">Precio total (opcional)</label><input class="input" id="v-p" type="number" inputmode="decimal" min="0" step="0.01" placeholder="€" value="${v.precioTotal ?? ""}"></div>
        <div class="field"><label for="v-n">Notas (opcional)</label><textarea class="input" id="v-n" placeholder="Cupón, sitio, qué tal el servicio…">${esc(v.notas)}</textarea></div>
        <div class="field"><span class="lbl">Foto de recuerdo (opcional)</span>
          <div class="photo-box" id="ph-box"></div>
          <input type="file" id="ph-file" accept="image/*" hidden></div>
        <div id="dishes-slot"></div>
        <div class="btn-row"><button class="btn primary" type="submit">${editing ? "Guardar cambios" : "Guardar visita"}</button></div>
        ${editing ? `<button class="btn danger" type="button" id="v-del">Borrar visita</button>` : ""}
      </form>`;

    let tipo = v.tipo;
    const form = root.querySelector("#vform");
    const list = editing ? dishesOf(editing.id).map(d => ({ ...d })) : [];
    // ---- Foto de recuerdo
    const photo = { data: null, removed: false };   // data: foto nueva elegida (data URL)
    const box = form.querySelector("#ph-box"), fileInput = form.querySelector("#ph-file");
    const paintPhoto = async () => {
      const shown = photo.data || (!photo.removed && editing?.fotoV ? await getPhoto(editing.id, editing.fotoV) : null);
      const waiting = !shown && !photo.removed && editing?.fotoV;
      box.innerHTML = shown ? `<img src="${shown}" alt="Foto de la visita"><div class="btn-row"><button class="btn small" type="button" data-ph="pick">Cambiar</button><button class="btn small danger" type="button" data-ph="rm">Quitar</button></div>`
        : `<button class="photo-add" type="button" data-ph="pick">${waiting ? "📷 La foto aún no ha llegado a este móvil" : "📷 Añadir foto"}</button>${waiting ? `<button class="btn small danger" type="button" data-ph="rm" style="margin-top:8px">Quitar foto</button>` : ""}`;
    };
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-ph]"); if (!b) return;
      if (b.dataset.ph === "pick") fileInput.click();
      else { photo.data = null; photo.removed = true; paintPhoto(); }
    });
    fileInput.addEventListener("change", async () => {
      const f = fileInput.files[0]; fileInput.value = "";
      if (!f) return;
      try { photo.data = await compressImage(f); photo.removed = false; paintPhoto(); }
      catch (err) { toast(err.message || "No se pudo leer la foto", { error: true }); }
    });
    paintPhoto();

    const ed = dishesEditor(root.querySelector("#dishes-slot"), list, () => form.querySelector("#v-r").value);
    if (!editing) ed.add();
    form.querySelector("#v-tipo").addEventListener("click", e => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      tipo = b.dataset.v;
      form.querySelectorAll("#v-tipo button").forEach(x => x.classList.toggle("on", x === b));
    });

    form.addEventListener("submit", async e => {
      e.preventDefault();
      const rid = form.querySelector("#v-r").value, fecha = form.querySelector("#v-f").value;
      if (!rid || !restaurantById(rid)) return toast("Elige el restaurante", { error: true });
      if (!fecha) return toast("Pon la fecha", { error: true });
      const p = form.querySelector("#v-p").value;
      const ds = ed.value();
      if (ds.error) return toast(ds.error, { error: true });
      const vid = editing?.id || uuid();
      let foto = {};
      if (photo.data) { const v = newPhotoVersion(); await putPhoto(vid, photo.data, v); foto = { fotoV: v }; }
      else if (photo.removed && editing?.fotoV) { await removePhoto(vid); foto = { fotoV: null }; }
      saveVisit({ id: vid, restauranteId: rid, fecha, tipo, precioTotal: p === "" ? null : Math.max(0, Number(p)), notas: form.querySelector("#v-n").value.trim(), ...foto }, ds.list);
      if (!editing) confetti();
      toast(editing ? "Visita actualizada" : "¡Visita guardada!");
      location.hash = `#/r/${rid}`;
    });

    form.querySelector("#v-del")?.addEventListener("click", async () => {
      if (!await confirmSheet({ title: "¿Borrar esta visita?", text: "También se borrarán sus platos.", ok: "Borrar", danger: true })) return;
      deleteVisit(editing.id);
      toast("Visita borrada");
      location.hash = `#/r/${v.restauranteId}`;
    });
  }
};

// ---- Editor de platos: nombre (con autocompletado), quién, estrellas y comentario
function dishesEditor(slot, list, getRid) {
  const { people } = getState().settings;
  slot.innerHTML = `<div class="field"><span class="lbl">Platos</span></div><datalist id="dish-names"></datalist><div class="form" id="dish-list"></div>
    <button class="btn" type="button" id="dish-add" style="margin-top:10px;width:100%">+ Añadir plato</button>`;
  const box = slot.querySelector("#dish-list");
  const fillNames = () => { slot.querySelector("#dish-names").innerHTML = dishNameSuggestions(getRid()).map(n => `<option value="${esc(n)}">`).join(""); };
  fillNames();
  document.getElementById("v-r")?.addEventListener("change", fillNames);

  function paint(d, el) {
    el.innerHTML = `<div class="dish-top"><input class="input" list="dish-names" placeholder="Plato (Big Mac, Bucket…)" value="${esc(d.nombre)}" maxlength="60" autocomplete="off" data-f="nombre"><button type="button" class="x" aria-label="Quitar plato" data-rm>✕</button></div>
      <div class="seg" data-f="quien"><button type="button" data-v="p1" class="${d.quien === "p1" ? "on" : ""}">${esc(people.p1)}</button><button type="button" data-v="p2" class="${d.quien === "p2" ? "on" : ""}">${esc(people.p2)}</button></div>
      <div class="dish-rate"><span class="stars-slot"></span><span class="rate-val">${d.valoracion ? d.valoracion : "–"}</span></div>
      <input class="input" placeholder="Comentario (opcional)" value="${esc(d.comentario || "")}" maxlength="200" data-f="comentario">`;
    el.querySelector(".stars-slot").replaceWith(starPicker(d.valoracion || 0, v => { d.valoracion = v; el.querySelector(".rate-val").textContent = v || "–"; }));
  }
  function add(d = { nombre: "", quien: getDevice().me, valoracion: 0, comentario: "" }) {
    if (!list.includes(d)) list.push(d);
    const el = document.createElement("div"); el.className = "dish"; el._d = d;
    paint(d, el); box.appendChild(el);
    return el;
  }
  list.forEach(d => add(d));
  box.addEventListener("input", e => { const f = e.target.dataset.f, el = e.target.closest(".dish"); if (f && el && f !== "quien") el._d[f] = e.target.value; });
  box.addEventListener("click", e => {
    const el = e.target.closest(".dish"); if (!el) return;
    if (e.target.closest("[data-rm]")) { list.splice(list.indexOf(el._d), 1); el.remove(); }
    const q = e.target.closest('[data-f="quien"] [data-v]');
    if (q) { el._d.quien = q.dataset.v; el.querySelectorAll('[data-f="quien"] button').forEach(b => b.classList.toggle("on", b === q)); }
  });
  slot.querySelector("#dish-add").addEventListener("click", () => add().querySelector("input").focus());
  return {
    add,
    value() {
      const out = [];
      for (const d of list) {
        const nombre = (d.nombre || "").trim();
        if (!nombre && !d.valoracion && !d.comentario) continue;      // plato vacío: se ignora
        if (!nombre) return { error: "Falta el nombre de un plato" };
        if (!d.valoracion) return { error: `Pon estrellas a «${nombre}»` };
        out.push({ id: d.id, nombre, quien: d.quien, valoracion: d.valoracion, comentario: (d.comentario || "").trim() });
      }
      return { list: out };
    }
  };
}
