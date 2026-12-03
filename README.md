# AppGordos 🍔

PWA para que Simón y María (Zaragoza) lleven el registro de las comidas y cenas que hacen en restaurantes de comida rápida: McDonald's, KFC, Burger King, Telepizza, Domino's, Five Guys, Foster's Hollywood, Goiko, Taco Bell, Pans & Company, Popeyes… (y los que añadáis). Cada visita lleva sus platos, quién se comió cada uno y una valoración de 0,5 a 5 estrellas.

- **Instalable** en el móvil (PWA) y **funciona sin conexión**.
- **Sin framework ni paso de build**: HTML, CSS y JavaScript con módulos ES. Se sirve tal cual desde GitHub Pages.
- **Los datos viven en el móvil** (IndexedDB). Si activáis la sincronización, se copian **cifrados** a un Gist secreto de GitHub para que los dos móviles vean lo mismo.

## Pantallas

| Pantalla | Qué hay |
|---|---|
| **Inicio** | Restaurantes como tarjetas (color, nº de visitas, nota media, última visita) y el botón **+** para una visita nueva. |
| **Detalle de restaurante** | Historial de visitas por fecha con sus platos y estrellas, y los platos que más repetís. |
| **Nueva / editar visita** | Restaurante, fecha (hoy por defecto), comida o cena, precio, notas, una **foto de recuerdo** y platos con autocompletado de los ya usados en ese restaurante, estrellas por plato y por persona. |
| **Ranking** | Mejores y peores platos (global y por restaurante), restaurante favorito y Simón vs María. |
| **Stats** | Visitas por mes, gasto por mes y por restaurante (si hay precios), plato más pedido y racha de semanas con visita. |
| **Ajustes** | Nombres de las personas, «quién soy yo» en este móvil, restaurantes (editar, añadir, archivar), sincronización y copia de seguridad. |

## Instalarla en el iPhone

1. Abre la dirección de la app en **Safari** (no vale otro navegador para instalarla en iOS).
2. Pulsa **Compartir** (el cuadrado con la flecha) → **Añadir a pantalla de inicio** → **Añadir**.
3. Ábrela desde el icono nuevo: se abre a pantalla completa, como una app normal.
4. Ve a **Ajustes → «Este dispositivo es de…»** y elige tu nombre, para que al apuntar platos salga preseleccionado quién eres.

En Android (Chrome) y en el ordenador (Chrome o Edge) aparece la opción **Instalar** en el menú del navegador.

> iOS puede borrar los datos de una web que no se usa durante semanas. Por eso conviene activar la sincronización o hacer copias de seguridad de vez en cuando.

## Sincronización entre los dos móviles

Los dos usáis **el mismo token de GitHub** y **la misma contraseña de cifrado**. Los datos se cifran en el propio móvil (AES-256-GCM, clave derivada de la contraseña con PBKDF2 de 310.000 iteraciones y compresión gzip) y se guardan en un **Gist secreto** llamado «AppGordos · datos cifrados (no editar)», en el archivo `appgordos.sync.json`. GitHub solo ve texto ilegible.

### 1. Crear el token (solo una vez, en la cuenta de GitHub que guardará los datos)

1. Con la sesión de GitHub iniciada, abre <https://github.com/settings/tokens/new?scopes=gist&description=AppGordos> (ya viene marcado **solo** el permiso `gist`).
2. En *Expiration* elige **No expiration** (o la fecha que prefieras; cuando caduque habrá que crear otro y ponerlo en los dos móviles).
3. Pulsa **Generate token** y copia el código `ghp_…`. Guárdalo en tu gestor de contraseñas: se muestra una sola vez.

Usa un token **creado solo para esta app**: con el permiso `gist` puede leer y escribir en tus Gists, pero en nada más de tu cuenta.

### 2. Primer móvil

**Ajustes → Sincronización → Configurar sincronización** → pega el token → elige una contraseña de cifrado (mínimo 8 caracteres; **apúntala**: si se pierde, los datos de la nube no se pueden recuperar) → **Conectar**. Se crea el Gist y se suben los datos.

### 3. Segundo móvil

1. Instala la app (ver arriba) y ábrela.
2. **Ajustes → Sincronización → Configurar sincronización**.
3. Pega **el mismo token** (si lo has perdido, crea otro con el enlace de arriba en la misma cuenta de GitHub) y escribe **la misma contraseña**.
4. **Conectar**. La app encuentra los datos de la nube y los **fusiona** con lo que hubiera en ese móvil, sin perder nada. Si la contraseña no coincide, avisa y no toca nada.

### Cuándo sincroniza

- 4 segundos después de cada cambio.
- Cada 2 minutos mientras la app está visible.
- Al volver a primer plano y al recuperar la conexión.
- Cuando pulsas **Sincronizar ahora** en Ajustes.

El estado se ve en Ajustes y como un indicador discreto en la cabecera. Sin conexión, los cambios quedan pendientes y se suben al volver.

### Fotos de recuerdo

Cada visita puede llevar **una foto**. Se reduce en el móvil (máx. 800 px, unos 60–100 KB) y se guarda en IndexedDB, **fuera** de los datos principales, para que la sincronización normal siga siendo ligera. La visita solo lleva `fotoV`, un código que cambia cuando se cambia o quita la foto.

Con la sincronización activa, las fotos se cifran igual que los datos y se suben a un **segundo Gist secreto** («AppGordos · fotos cifradas (no editar)»), **un archivo por foto** (`foto-<id de la visita>.json`). Se suben antes que los datos, y solo se bajan las que una visita tiene y este móvil aún no. En Ajustes → Sincronización se ve cuántas fotos hay aquí y cuántas faltan por subir. Si falta alguna, abre la app en el móvil que la hizo.

Límite: un Gist admite unos 300 archivos, es decir, **unas 300 fotos**. La copia de seguridad también incluye las fotos.

### Cómo funciona la fusión de datos

No hay «conflictos» que resolver a mano. Cada restaurante, visita y plato tiene un `id` (UUID) y un `updatedAt` (fecha ISO). Cuando en la nube hay una versión más nueva y en el móvil hay cambios sin subir, la app descifra lo de la nube, **fusiona registro a registro** y sube el resultado con la versión siguiente:

- Un registro que solo existe en un lado se **conserva** (altas en los dos móviles: se suman).
- Si el mismo registro está en los dos, **gana el `updatedAt` más reciente**. Si a alguno le falta la fecha, o hay empate exacto, gana el de la nube.
- Los **borrados son lógicos** (`deleted: true` + `updatedAt`): borrar es una edición más, y gana si es más reciente que la edición del otro móvil. Los borrados de más de 90 días se eliminan del todo.
- Los restaurantes precargados tienen un `id` fijo, así que no se duplican cuando los dos móviles arrancan por separado.
- **Subidas simultáneas:** cada subida lleva un código aleatorio (`nonce`). Si los dos móviles suben a la vez y uno pisa al otro, el que ha perdido lo detecta en la siguiente comprobación y vuelve a fusionar. No se pierde ningún cambio.
- La fusión es la función pura `mergeStates(local, remote)` de [`js/merge.js`](js/merge.js).

Limitaciones: el reloj de los dos móviles debería estar en hora (se compara `updatedAt`), y la fusión es por registro, no por campo: si los dos editáis **el mismo plato** a la vez, se queda la edición más reciente entera. El token y la contraseña **solo se guardan en cada móvil**: nunca van al Gist ni a las copias de seguridad. El ajuste «quién soy yo» también es propio de cada móvil.

## Copia de seguridad

**Ajustes → Copia de seguridad → Exportar** guarda un `.json` con todos los datos (en el iPhone, por la hoja de compartir: «Guardar en Archivos»). **Importar** lo **fusiona** con lo que haya (nunca borra nada). El archivo no incluye token ni contraseña.

## Tests

La fusión tiene tests sencillos (alta en ambos lados, edición del mismo registro, borrado vs edición, poda de tombstones, idempotencia…):

```
npm test
```

o abre `js/merge.test.html` en el navegador con un servidor local (los módulos ES no funcionan con `file://`).

## Desarrollo en local

```
python -m http.server 8080
```

y abre <http://localhost:8080>. Al publicar cambios, **sube `VERSION` en [`sw.js`](sw.js)** para que los móviles descarguen la nueva versión, y añade a `FILES` cualquier archivo nuevo.

Para regenerar los iconos PNG: `npm run icons`.

## Despliegue en GitHub Pages

*Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)`*. No hay paso de build: se sirve la raíz del repositorio.

## Estructura de archivos

```
index.html                 Página única (cabecera, contenedor de vistas, barra de pestañas)
manifest.webmanifest       Manifiesto PWA
sw.js                      Service worker: caché offline (red primero, copia si no hay conexión)
css/app.css                Estilos (naranja ketchup, tema claro)
fonts/                     Nunito (variable, latin) en local
icons/                     Iconos 192, 512, apple-touch y SVG
tools/make-icons.mjs       Generador de los iconos PNG (sin dependencias)
js/app.js                  Arranque y enrutado por hash
js/db.js                   IndexedDB (clave-valor)
js/state.js                Estado, migraciones, precarga de restaurantes, ajustes del dispositivo
js/data.js                 Altas/ediciones/borrados lógicos y consultas
js/merge.js                mergeStates(local, remote): fusión pura por id
js/merge.test.js|.html     Tests de la fusión (Node o navegador)
js/sync.js                 Gist cifrado: AES-GCM + PBKDF2 + gzip, rev y nonce, fusión automática
js/backup.js               Exportar / importar JSON (con fotos)
js/photos.js               Fotos: reducir, guardar en IndexedDB, pendientes de subir
js/ui.js                   Utilidades: fechas, avisos, hojas modales, estrellas, confeti
js/views/inicio.js         Inicio
js/views/detalle.js        Detalle de restaurante
js/views/visita.js         Nueva / editar visita y editor de platos
js/views/ranking.js        Ranking
js/views/stats.js          Estadísticas
js/views/ajustes.js        Ajustes
js/views/sync-ui.js        Tarjetas y asistente de sincronización y copia de seguridad
```

## Modelo de datos

```
settings      { people: { p1: "Simón", p2: "María" }, updatedAt }
restaurants[] { id, nombre, color, emoji, archived, updatedAt, deleted }
visits[]      { id, restauranteId, fecha, tipo: "comida"|"cena", precioTotal?, notas, updatedAt, deleted }
dishes[]      { id, visitaId, nombre, quien: "p1"|"p2", valoracion: 0.5–5, comentario?, updatedAt, deleted }
```

`quien` guarda la posición (`p1`/`p2`) y no el nombre, para que renombrar a una persona no deje platos huérfanos.
