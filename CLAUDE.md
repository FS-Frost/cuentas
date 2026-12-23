# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es esto

PWA estática (SvelteKit + Svelte 5 + Tailwind, desplegada en GitHub Pages: https://fs-frost.github.io/cuentas/) para gestionar comprobantes de pago organizados en carpetas con la estructura `[año]/[mes]/[servicio]/[comprobantes]`, dentro de una carpeta del equipo del usuario a la que accede con la **File System Access API**. El estado pagado/pendiente de un servicio se **deriva** de si tiene archivos (nunca se guarda). Ver README.md para el detalle funcional.

La versión anterior era una app de escritorio Electrobun; quedó en el tag `desktop-final` y ya no se mantiene. Ambas usan la misma estructura de carpetas y el mismo `.cuentas.json` (`version: 1`).

## Comandos

```bash
bun install
bun run test        # tests con bun:test (tests/*.test.ts)
bun run dev         # vite dev en http://localhost:5000
bun run build       # build estático a build/ (en CI con BASE_PATH=/cuentas)
bun run preview     # sirve build/
bun run typecheck   # svelte-kit sync + tsc --noEmit
bun run check       # svelte-kit sync + svelte-check
bun run lint        # check + eslint .
bun run make:icon   # regenera static/icon-192.png e icon-512.png
```

Un solo test: `bun test tests/accounts.test.ts -t "nombre del test"`.

En Git Bash (Windows), para compilar con base path hay que evitar la conversión de rutas: `MSYS_NO_PATHCONV=1 BASE_PATH=/cuentas bun run build`.

## Arquitectura

Todo corre en el navegador; no hay backend. Capas:

- **`src/lib/domain/`** — lógica pura de dominio.
  - `accounts.ts` — listar/crear periodos-meses-servicios-archivos, importar, renombrar, borrar, plantilla de recurrentes, copiar mes anterior, pendientes. Recibe un `Fs` como primer parámetro; no sabe de navegador ni de node.
  - `naming.ts` — parseo/formato tolerante de nombres de mes (`NN. Nombre`), categoría de servicio (prefijo `[X]`), validación de nombres y colisiones de archivos. Puro.
  - `metadata.ts` — lectura/escritura de `.cuentas.json` (notas, recurrentes y `dueDays`: día de pago 1-31 por carpeta de servicio, válido para todos los meses) con read-modify-write. Al renombrar un servicio el día se **copia** al nombre nuevo (los otros meses siguen con el viejo).
  - `types.ts` — modelos (`ServiceInfo`, `TargetRef`, `OpResult`, etc.).
- **`src/lib/fs/`** — abstracción de filesystem.
  - `port.ts` — interfaz `Fs` (rutas como arrays de segmentos relativos a la raíz) y `renameWithFallback` (intenta `move()` nativo; si no existe o falla, copia recursiva + borrado).
  - `browser.ts` — `Fs` sobre `FileSystemDirectoryHandle`. Escrituras con `createWritable()` (atómicas).
  - `fs-access.d.ts` — tipos de la API que lib.dom aún no trae (`showDirectoryPicker`, permisos, `move`).
- **`src/lib/root.ts`** — selección de la carpeta raíz (`chooseFolder`, sin guardar), persistencia del handle en IndexedDB (`saveRoot`, solo tras validar) y permisos (`unsupported` / `none` / `needs-permission` / `ready`).
- **`src/lib/api.ts`** — fachada que usa la UI: un método por operación, devuelve `OpResult` (o variantes con contador) en vez de lanzar. Opera sobre el `Fs` activo (`setFs`).
- **`src/lib/store.svelte.ts`** — estado global de UI (runes). Sin watcher. Al volver el foco (`focus`/`visibilitychange`) `refreshOnFocus` relee solo el mes visible y recalcula los pendientes del año (12 meses) como mucho cada 5 min (`PENDING_REFRESH_MIN_MS`); el botón Recargar (`reload`) relee todo. `refreshTick` avisa a los paneles del mes (ServicePanel) y `pendingTick` al de pendientes (PendingPanel), para que un foco no dispare la lectura del año.
  - Para cambiar año y mes a la vez usar `goTo(period, monthNN)` (un solo refresco); encadenar `setPeriod` + `setMonth` muestra un instante el mes equivocado. `createPeriod(year, monthNN?, withTemplate)` va a Enero de ese año (al mes actual si es el año en curso) y, con `withTemplate`, crea los recurrentes en los 12 meses (`accounts.applyTemplateToYear`, solo lo que falte). Los avisos de crear año («+ Nuevo año» y `›` hacia un año inexistente) muestran la casilla «Crear también los N recurrentes», marcada por defecto, solo si la plantilla no está vacía; el menú `Año ▾` tiene «Aplicar plantilla a {año}» para años ya creados.
  - `pickRoot(mode)` — `"existing"` (ya tiene carpeta; también lo usa "Cambiar carpeta") o `"new"` (empezar desde cero: crea el año actual con sus 12 meses). Antes de guardar valida con `accounts.inspectRoot`: si la carpeta parece un año (nombre de 4 dígitos o contiene carpetas de mes, y sin periodos propios) muestra `rootWarning` y no la usa; en `"new"`, si no está vacía (entradas que no son periodos ni ocultos/sistema) pide confirmación (`pendingStart` → `confirmStart`/`cancelStart`); si ya tiene periodos, la abre tal cual.
- **Abrir comprobantes:** PDF/imagen se abren en el visor de la app (`Viewer.svelte`, pantalla completa sobre el panel del servicio: PDF en `<iframe>` con el visor del navegador, imagen ajustada con clic para tamaño real, ‹ › y flechas entre los previsualizables del servicio, Escape cierra solo el visor). El resto se descarga directo. `src/lib/openFile.ts` tiene `openOrDownload` (pestaña nueva: se abre antes del `await` para no perder el gesto del usuario; blob re-tipado con el MIME por extensión) y `downloadBlob`, que usa el visor para «Abrir en pestaña» y «Descargar».
- **`src/lib/components/`** — un componente por vista/panel. `TopBar` = una fila (navegador `‹ Mes Año ›` con grilla de meses, menú `Año ▾` con años/nuevo/renombrar/eliminar, pendientes, ⟳ Recargar y ⚙ Configuración) + fila de pestañas. La configuración (tema, recordatorios con notificación de prueba, carpeta, versión/GitHub) vive en `SettingsModal.svelte` (⚙), por secciones; no hay menú `⋯`. En la barra solo van navegación y acciones del día a día. Menús (grilla de meses, `Año ▾`) con `Menu.svelte` (cierra con clic fuera y Escape).
  - El mes (`Dashboard`) y los Pendientes del año (`PendingPanel`) se muestran como **tablas** con `ServiceTable.svelte`: filtro por columna en el encabezado (selección o texto) y orden con clic en el encabezado (asc → desc → por defecto). La lógica pura (`normalize` sin mayúsculas ni tildes, `applyFilters`, `sortRows`, `NONE` = «Sin categoría») vive en `src/lib/table.ts` y se testea en `tests/table.test.ts`. Los filtros viven en el store (`monthFilters`/`pendingFilters`) y se mantienen al cambiar de mes. No hay búsqueda global ni vista Buscar: filtrar es por tabla.
- **Recordatorios de pago:**
  - `src/lib/reminders.ts` — cálculo puro compartido por página y worker: `dueDateFor` (días 29-31 se ajustan al fin de mes), `overdueFrom` (vencida = sin pagar con fecha `<= hoy`, cualquier año), `notificationText`. Tests en `tests/reminders.test.ts`.
  - `accounts.listDueSnapshot` recorre todos los años y arma la **copia** (`DueItem[]`, sin notas ni archivos) que el store guarda en IndexedDB (`src/lib/kv.ts`, misma base `cuentas`/`kv` que `root.ts`).
  - `src/lib/notifyDaily.ts` — contador del ícono (`setAppBadge`) + **una** notificación agrupada por día (tag fijo, último día en `reminders.lastNotified`). La usan el store (al cargar, al editar y al cambiar el día con la app abierta) y el worker.
  - `src/service-worker.ts` — `periodicsync` (tag `cuentas-vencidas`, PWA instalada) usa **solo la copia**: el worker **nunca** lee la carpeta. `notificationclick` enfoca la app (mensaje `open-overdue`) o abre `?view=overdue`.
  - `src/lib/notifications.svelte.ts` — permiso (se pide al poner el primer día de pago, nunca al abrir), interruptor de la configuración, `sendTest` (notificación de prueba con tag propio, no cuenta como el aviso del día; no pre-valida el permiso: intenta `showNotification` y, si falla, informa el error real y ambas vías del permiso y relee el estado). En la PWA instalada de Edge `Notification.permission` y `permissions.query` pueden contradecirse: el estado usa `effectivePermission` (`denied` si cualquiera lo dice). Si ambas vías dicen `granted` y `showNotification` igual falla («No notification permission…»), la causa vista fue el interruptor general de notificaciones de **Windows** apagado (`new Notification` no lanza error pero no se muestra): el mensaje de la prueba lo sugiere y registro de Periodic Sync (`serviceWorker.ready` con límite de tiempo). Sin servidor ni Web Push: los datos no salen del equipo.
  - UI: campo «Día de pago» en `ServicePanel` y en `RecurringSettings`; columna «Vence» en la tabla del mes; banner y pestaña **Vencidas** (`OverduePanel`) solo si hay vencidas.
- **Pendientes y recurrentes:**
  - «Pendiente» = sin comprobante en el **mes actual o anterior**: regla única `isPastOrCurrentMonth` (`src/lib/reminders.ts`), la usan la insignia de la barra y la vista Pendientes (nunca meses futuros; un año futuro muestra «aún no empieza»). Pendientes tiene columna «Vence» como la tabla del mes.
  - Recurrentes (`RecurringSettings`) es una tabla con `ServiceTable`; agregar/editar en un modal que guarda al confirmar (sin botón Guardar), quitar con `ConfirmModal`. `store.upsertRecurring` / `removeRecurring` / `promoteToRecurring`; duplicados por `accounts.sameService` (categoría + nombre, sin mayúsculas). Quitar o promocionar un recurrente **no** toca carpetas ni comprobantes. Al quitar, su día de pago se conserva si alguna carpeta de cualquier mes usa ese nombre (`accounts.isServiceFolderUsed`) y se borra si no (quedaría sin efecto); el modal dice cuál de los dos casos aplica; al editar el nombre, el día va al nombre nuevo y el viejo conserva el suyo.
  - Panel del servicio: encabezado «Mes Año · Categoría» (el mismo nombre existe en todos los meses), insignia «Recurrente» y «+ Agregar a recurrentes» si no está en la plantilla.
- **`src/lib/version.ts`** — commit y fecha del build (`__BUILD_SHA__`/`__BUILD_TIME__` vía `define` en `vite.config.ts`; `GITHUB_SHA` en CI, "dev" en local), visibles en Configuración → Acerca de.
- **`src/routes/`** — una sola ruta (`+page.svelte`), `prerender = true`, `ssr = false`.
- **`src/service-worker.ts`** — cachea el build por `version` para abrir offline. Solo `_app/immutable/*` (con hash) se sirve caché-primero; el HTML y el resto van **red-primero** (`no-cache`) con la caché como respaldo offline. Nunca servir el HTML caché-primero: queda pegado y la app no se actualiza. El precache del `install` usa `cache: "reload"` (GitHub Pages manda `max-age=600`).

Para agregar una operación: lógica en `domain/accounts.ts` (con test en `tests/`), método en `lib/api.ts`, uso en el componente.

### Reglas de la plataforma

- Solo Chrome/Edge de escritorio (File System Access API). En otros navegadores `Onboarding` muestra "Navegador no soportado".
- **Eliminar es definitivo** (`removeEntry`, no hay papelera). La UI siempre confirma con `ConfirmModal` y lo dice explícitamente; eliminar un año entero exige además escribir el año para habilitar el botón.
- Años: se renombran y eliminan desde la barra superior (`renamePeriod`/`deletePeriod` en el store); `renameEntry` exige 4 dígitos para un periodo (si no, `listPeriods` dejaría de verlo). Los meses son fijos (`NN. Nombre`) y **no** se renombran, eliminan ni vacían desde la UI.
- No existe "abrir con el sistema" ni "mostrar en carpeta".
- `move()` no está disponible para directorios en Chromium (verificado en Edge): renombrar periodo/mes/servicio usa el fallback copiar + borrar. Si se interrumpe, puede quedar una copia parcial con el nombre nuevo (la original queda intacta).
- El navegador no expone rutas absolutas; solo el nombre de la carpeta raíz.
- `queryPermission` puede no resolver nunca (visto en la PWA instalada de Edge con una carpeta real guardada; la consola queda vacía). `root.loadRoot` lo corta a los 1 s (`QUERY_PERMISSION_TIMEOUT_MS`) y lo trata como `needs-permission` (pantalla Reconectar). `requestPermission` tiene el mismo problema, así que "Reconectar" no lo usa: abre el selector (`pickRoot("existing")`, que el navegador posiciona en la última carpeta por el `id` "cuentas-root") y la nueva elección reemplaza al handle guardado. Toda llamada a la API del navegador en el arranque debe tener un límite así; nunca dejar `app.loading` esperando una promesa sin cota.
- La pantalla de carga (`+page.svelte`) muestra `app.loadingStep`: `loadRoot(onStep)` y `loadAll(showProgress)` lo actualizan, incluido el avance por mes vía `listPending(..., onMonth)`. `useRoot` activa `loading` también al reconectar o elegir carpeta; los refrescos por foco/Recargar no lo activan.

### Tests

`tests/support/nodeFs.ts` implementa `Fs` sobre `node:fs` en una carpeta temporal (`fs.mkdtemp` + `fs.rm` en `afterEach`). `nodeFs(root, { withMove: false })` fuerza el camino de fallback de renombrado. Los tests ejercitan `domain/` directamente.

### Deploy

`.github/workflows/deploy.yml`: en cada push a `main` corre lint + tests + build con `BASE_PATH=/cuentas` y publica `build/` en la rama `gh-pages` (Pages sirve esa rama).

## Notas de código

- `tsconfig.json` extiende `.svelte-kit/tsconfig.json` (generado por `svelte-kit sync`); incluye `src/` y `tests/`. `lib` agrega `DOM.AsyncIterable` para iterar directorios.
- ESLint (`eslint.config.js`) desactiva `no-unused-vars` en favor de `@typescript-eslint/no-unused-vars` con `argsIgnorePattern: "^_"` — parámetros no usados se prefijan con `_`. `svelte/no-navigation-without-resolve` ignora `<a href>` (app de una sola ruta; los únicos enlaces son externos, ej. GitHub vía `GITHUB_URL` en `store.svelte.ts`).
- Modo oscuro: la variante `dark:` depende de la clase `.dark` en `<html>` (`@custom-variant` en `src/app.css`). `src/lib/theme.svelte.ts` guarda la preferencia Sistema/Claro/Oscuro en `localStorage` ("cuentas-theme", por navegador) y el script inline de `src/app.html` la aplica antes de pintar; ambos deben mantener la misma lógica. Toda clase de color nueva en un componente lleva su variante `dark:` (equivalencias: `bg-white`→`dark:bg-slate-900`, `text-slate-800`→`dark:text-slate-100`, `text-slate-500`→`dark:text-slate-400`, `border-slate-200`→`dark:border-slate-700`, tintes `-50/-100`→`dark:…-950/40` o `-900/40`). Fondo y texto base oscuros en `src/app.css`.
- Los íconos de la PWA se generan con `scripts/make-icon.ts` (PNG a mano, sin dependencias); para un diseño propio, reemplazar `static/icon-*.png`.
