<script lang="ts">
  // Configuración de la app (⚙ en la barra): apariencia, recordatorios,
  // carpeta y acerca de. Las acciones del día a día (Recargar) viven en la barra.
  import { app, GITHUB_URL } from "../store.svelte";
  import { theme, type ThemePref } from "../theme.svelte";
  import { notifications } from "../notifications.svelte";
  import { pushToast } from "../toast.svelte";
  import { BUILD_DATE, BUILD_SHORT, BUILD_URL } from "../version";
  import Modal from "./Modal.svelte";
  import Icon from "./Icon.svelte";

  let { onClose }: { onClose: () => void } = $props();

  const THEMES: { value: ThemePref; label: string }[] = [
    { value: "system", label: "Sistema" },
    { value: "light", label: "Claro" },
    { value: "dark", label: "Oscuro" },
  ];

  const STATUS: Record<string, string> = {
    on: "Activadas",
    off: "Desactivadas",
    default: "Desactivadas",
    denied: "Bloqueadas por el navegador",
    unsupported: "No disponibles en este navegador",
  };

  const isOn = $derived(notifications.status === "on");
  const locked = $derived(notifications.status === "denied" || notifications.status === "unsupported");

  async function toggleNotifications() {
    if (locked) return;
    if (isOn) await notifications.disable();
    else await notifications.enable();
  }

  let testing = $state(false);
  async function sendTest() {
    testing = true;
    try {
      const error = await notifications.sendTest();
      if (error) pushToast(error, "error");
      else pushToast("Notificación de prueba enviada. Si no la ves, revisa la configuración de Windows.", "success");
    } finally {
      testing = false;
    }
  }

  async function changeFolder() {
    // El selector necesita el gesto del clic; el modal se cierra solo si se eligió carpeta.
    if (await app.pickRoot("existing")) onClose();
  }

  // Edge no deja abrir edge:// desde una página: se copia para pegarla en la barra.
  const NOTIFY_SETTINGS_URL = "edge://settings/content/notifications";
  let copied = $state(false);
  async function copySettingsUrl() {
    try {
      await navigator.clipboard.writeText(NOTIFY_SETTINGS_URL);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      /* sin portapapeles: la dirección queda visible para copiarla a mano */
    }
  }

  const sectionTitle = "mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500";
  const secondaryBtn =
    "rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50";
</script>

<Modal title="Configuración" {onClose}>
  <div class="flex flex-col gap-6">
    <!-- Apariencia -->
    <section>
      <h3 class={sectionTitle}>Apariencia</h3>
      <div class="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 p-0.5" role="radiogroup" aria-label="Tema">
        {#each THEMES as t (t.value)}
          <button
            class="rounded-md px-3 py-1.5 text-sm {theme.pref === t.value
              ? 'bg-blue-600 font-medium text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}"
            role="radio"
            aria-checked={theme.pref === t.value}
            onclick={() => theme.set(t.value)}
          >{t.label}</button>
        {/each}
      </div>
    </section>

    <!-- Recordatorios -->
    <section>
      <h3 class={sectionTitle}>Recordatorios de pago</h3>
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <p class="text-sm text-slate-700 dark:text-slate-200">
            Notificación de Windows el día de pago y cada día siguiente hasta subir el comprobante.
          </p>
          <p class="mt-0.5 text-xs {notifications.status === 'denied' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}">
            {STATUS[notifications.status]}{#if isOn}{notifications.background === "periodic"
                ? " · también con la app cerrada"
                : " · solo con la app abierta"}{/if}
          </p>
        </div>
        <button
          class="relative h-6 w-11 shrink-0 rounded-full transition {isOn ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'} disabled:opacity-50"
          role="switch"
          aria-checked={isOn}
          aria-label="Recordatorios de pago"
          disabled={locked}
          onclick={toggleNotifications}
        >
          <span class="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition {isOn ? 'translate-x-5' : ''}"></span>
        </button>
      </div>

      {#if isOn}
        <button class="{secondaryBtn} mt-3" onclick={sendTest} disabled={testing}>
          Enviar notificación de prueba
        </button>
      {/if}

      {#if notifications.status === "denied"}
        <!-- El navegador no deja volver a pedir el permiso: hay que desbloquearlo a mano. -->
        <details class="mt-3 rounded-md bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-800 dark:text-amber-200" open>
          <summary class="cursor-pointer font-medium">¿Cómo desbloquearlas?</summary>
          <ol class="mt-2 list-decimal space-y-1.5 pl-5">
            <li>En la app instalada: menú <strong>…</strong> de la ventana → Permisos → Notificaciones: <strong>Permitir</strong>.</li>
            <li>
              O abre en Edge
              <span class="mx-1 inline-flex items-center gap-1 align-middle">
                <code class="break-all rounded bg-amber-100 dark:bg-amber-900/40 px-1 py-0.5 font-mono text-xs">{NOTIFY_SETTINGS_URL}</code>
                <button class="rounded px-1.5 py-0.5 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/60" onclick={copySettingsUrl}>{copied ? "Copiado" : "Copiar"}</button>
              </span>
              y quita este sitio de «Bloquear».
            </li>
            <li>En Windows: Configuración → Sistema → Notificaciones → activa el interruptor general <strong>Notificaciones</strong> y también Edge y Cuentas; luego reinicia Edge.</li>
          </ol>
          <p class="mt-2 text-amber-700 dark:text-amber-300">Al volver a la app se detecta solo.</p>
        </details>
      {/if}
    </section>

    <!-- Carpeta -->
    <section>
      <h3 class={sectionTitle}>Carpeta</h3>
      <div class="flex items-center justify-between gap-4">
        <div class="flex min-w-0 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <Icon name="folder" class="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
          <span class="truncate" title={app.rootName ?? ""}>{app.rootName ?? "—"}</span>
        </div>
        <button class={secondaryBtn} onclick={changeFolder}>Cambiar</button>
      </div>
    </section>

    <!-- Acerca de -->
    <section>
      <h3 class={sectionTitle}>Acerca de</h3>
      <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
        <a
          class="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
          href={BUILD_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="Ver este commit en GitHub"
        >Versión {BUILD_SHORT} · {BUILD_DATE}</a>
        <a
          class="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
        ><Icon name="github" class="h-4 w-4" />Ver en GitHub</a>
      </div>
    </section>
  </div>
</Modal>
