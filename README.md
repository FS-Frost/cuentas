# Cuentas

![deploy](https://github.com/FS-Frost/cuentas/actions/workflows/deploy.yml/badge.svg)

https://fs-frost.github.io/cuentas/

App web (PWA instalable) para gestionar comprobantes de cuentas organizados en
carpetas de tu equipo:

```
[año]/[mes]/[servicio]/[comprobantes].(pdf|jpg|…)
Ej: 2026/04. Abril/[Depto] Aguas Andinas/Comprobante_Pago_Cta_1234567.pdf
```

La app trabaja directo sobre una carpeta local mediante la File System Access
API: **tus archivos nunca salen de tu equipo** (el sitio es estático, sin backend).

## Requisitos

- **Chrome o Edge de escritorio.** Firefox y Safari no permiten acceder a carpetas locales.
- Una carpeta raíz normal (ej. `Documentos\Cuentas` u `OneDrive\Cuentas`). El navegador
  no deja elegir la raíz de un disco, la carpeta de usuario ni carpetas del sistema.

## Características

- Al inicio: **"Ya tengo mi carpeta"** (elige la carpeta que contiene los años) o
  **"Empezar desde cero"** (elige una carpeta vacía y la app crea el año actual con sus
  12 meses; después agregas tus cuentas con «+ Servicio»). Si eliges por error la
  carpeta de un año (ej. `Cuentas\2026`), la app avisa y no la usa.
- Carpeta raíz recordada entre visitas (puede pedir "Reconectar" con un clic al volver).
- Crear periodos (año) → genera los 12 meses automáticamente y, si confirmas la casilla,
  también los servicios recurrentes en los 12 meses (para un año ya creado: menú Año →
  «Aplicar plantilla a {año}»). Renombrar o eliminar un
  año desde la barra superior (eliminar pide escribir el año para confirmar).
- Dashboard por mes con tarjetas de servicio. Navegación `‹ Noviembre 2026 ›` (cruza de
  año y ofrece crear el año si no existe) y grilla de meses al hacer clic en el título.
- **Estado automático**: un servicio con ≥1 comprobante = _pagado_; sin comprobantes = _pendiente_.
- Categoría opcional por prefijo `[X]` en el nombre del servicio.
- Importar comprobantes por **arrastrar y soltar** o botón (siempre copia el original).
- PDF e imágenes se abren en un **visor dentro de la app** a pantalla completa (‹ › para
  pasar entre los comprobantes del servicio, con opción de abrir en otra pestaña o
  descargar); otros archivos se descargan.
- Notas por servicio (guardadas en `.cuentas.json` en la raíz).
- **Día de pago** por servicio (1-31, vale para todos los meses; en el panel del servicio o en
  Recurrentes). El día que vence y cada día siguiente hasta subir el comprobante:
  notificación de Windows (una por día, agrupada), número en el ícono de la app, banner y
  pestaña **Vencidas** (de cualquier año). Con la PWA instalada también avisa con la app
  cerrada (Periodic Background Sync: aprox. una vez al día, cuando el navegador decida, y
  con los datos de la última vez que abriste la app). Se activa o apaga en Configuración (⚙), que también permite enviar una notificación de prueba.
- Servicios recurrentes (plantilla) en tabla, con día de pago; se agregan con «+ Recurrente»
  o desde el panel de un servicio («+ Agregar a recurrentes»). "Aplicar plantilla" y
  "Copiar mes anterior" crean las carpetas que falten en un mes.
- El mes se ve como tabla (Estado · Tipo · Servicio · Comprobantes) con filtro por columna
  (texto sin mayúsculas ni tildes, o selección) y orden por columna; los filtros se
  mantienen al cambiar de mes.
- Pendientes del año en tabla (Mes · Tipo · Servicio · Vence), solo del mes actual hacia
  atrás, con los mismos filtros.
- Refresco al volver a la ventana y botón Recargar (para cambios hechos desde el
  Explorador o la nube).
- Instalable y usable sin conexión; avisa cuando hay una versión nueva ("Recargar").
- Tema Sistema / Claro / Oscuro en Configuración (⚙; por defecto sigue a Windows). Ahí también
  se ve la versión instalada.

### Diferencias con la antigua app de escritorio

- **Eliminar es definitivo**: no pasa por la papelera del sistema.
- No hay "abrir con el programa predeterminado" ni "mostrar en carpeta".
- No hay auto-refresh instantáneo (se refresca al volver a la ventana).
- Renombrar carpetas copia y borra (el navegador no permite mover directorios).

La app de escritorio (Electrobun) quedó en el tag
[`desktop-final`](https://github.com/FS-Frost/cuentas/tree/desktop-final); usa la
misma estructura y el mismo `.cuentas.json`.

## Desarrollo

```bash
bun install
bun run dev         # http://localhost:5000
bun run test        # tests de la lógica de dominio
bun run lint        # svelte-check + eslint
bun run build       # build estático en build/
```

Otros scripts: `bun run preview`, `bun run typecheck`, `bun run make:icon`
(regenera los íconos de `static/`).

## Arquitectura

- **`src/lib/domain/`** — lógica de dominio pura sobre una interfaz `Fs`.
- **`src/lib/fs/`** — interfaz `Fs` e implementación con la File System Access API.
- **`src/lib/`** — fachada `api.ts`, estado de UI (`store.svelte.ts`), raíz/permisos (`root.ts`).
- **`src/lib/components/`** — componentes Svelte 5 + Tailwind.
- **`tests/`** — tests con `bun:test` usando una implementación de `Fs` sobre `node:fs`.

## Deploy

Cada push a `main` corre lint, tests y build en GitHub Actions y publica en la
rama `gh-pages` (ver `.github/workflows/deploy.yml`).
