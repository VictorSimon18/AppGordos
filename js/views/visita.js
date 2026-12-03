// Nueva / editar visita: restaurante, fecha, comida o cena, precio y notas.

import { restaurants, restaurantById, visitById, saveVisit, deleteVisit } from "../data.js";
import { esc, todayISO, toast, confirmSheet, confetti } from "../ui.js";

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
        <div id="dishes-slot"></div>
        <div class="btn-row"><button class="btn primary" type="submit">${editing ? "Guardar cambios" : "Guardar visita"}</button></div>
        ${editing ? `<button class="btn danger" type="button" id="v-del">Borrar visita</button>` : ""}
      </form>`;

    let tipo = v.tipo;
    const form = root.querySelector("#vform");
    form.querySelector("#v-tipo").addEventListener("click", e => {
      const b = e.target.closest("[data-v]"); if (!b) return;
      tipo = b.dataset.v;
      form.querySelectorAll("#v-tipo button").forEach(x => x.classList.toggle("on", x === b));
    });

    form.addEventListener("submit", e => {
      e.preventDefault();
      const rid = form.querySelector("#v-r").value, fecha = form.querySelector("#v-f").value;
      if (!rid || !restaurantById(rid)) return toast("Elige el restaurante", { error: true });
      if (!fecha) return toast("Pon la fecha", { error: true });
      const p = form.querySelector("#v-p").value;
      saveVisit({ id: editing?.id, restauranteId: rid, fecha, tipo, precioTotal: p === "" ? null : Math.max(0, Number(p)), notas: form.querySelector("#v-n").value.trim() }, []);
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
