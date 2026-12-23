<script lang="ts">
  // Visor de comprobantes a pantalla completa (PDF con el visor del navegador
  // en un iframe; imágenes con <img>). Solo recibe archivos previsualizables;
  // el resto se descarga sin pasar por aquí (ver ServicePanel).
  import { onDestroy, untrack } from "svelte";
  import type { FileInfo } from "../domain/types";
  import { mimeOf } from "../domain/naming";
  import { downloadBlob, openOrDownload } from "../openFile";
  import Icon from "./Icon.svelte";

  let {
    files,
    index = $bindable(),
    read,
    onClose,
    onError,
  }: {
    files: FileInfo[];
    index: number;
    read: (name: string) => Promise<Blob>;
    onClose: () => void;
    onError: (message: string) => void;
  } = $props();

  const file = $derived(files[index]);
  const isPdf = $derived(file?.ext === "pdf");

  let url = $state<string | null>(null);
  let blob: Blob | null = null;
  let loading = $state(true);
  let actualSize = $state(false);

  function revoke() {
    if (url) URL.revokeObjectURL(url);
    url = null;
  }

  // Cargar el archivo actual (y liberar el anterior) al cambiar de índice.
  $effect(() => {
    const current = file;
    if (!current) return;
    let cancelled = false;
    // untrack: leer `url` aquí haría que el efecto dependiera de ella y se
    // re-ejecutara al asignarla (ciclo infinito).
    untrack(() => {
      loading = true;
      actualSize = false;
      revoke();
    });
    read(current.name)
      .then((data) => {
        if (cancelled) return;
        // Re-tipar con el MIME por extensión: el visor de PDF lo necesita.
        blob = new Blob([data], { type: mimeOf(current.name) });
        url = URL.createObjectURL(blob);
      })
      .catch((e) => !cancelled && onError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && (loading = false));
    return () => {
      cancelled = true;
    };
  });

  onDestroy(revoke);

  function step(delta: number) {
    if (files.length < 2) return;
    index = (index + delta + files.length) % files.length;
  }

  async function openTab() {
    const current = file;
    const error = await openOrDownload(current.name, async () => blob ?? (await read(current.name)));
    if (error) onError(error);
  }

  function download() {
    if (blob) downloadBlob(file.name, blob);
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault(); // que el panel de abajo no se cierre también
      onClose();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      step(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      step(1);
    }
  }

  const btn =
    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-slate-200 hover:bg-white/10 disabled:opacity-40";
</script>

<svelte:window onkeydown={onKeydown} />

<div class="fixed inset-0 z-50 flex flex-col bg-slate-950" role="dialog" aria-modal="true" aria-label="Visor de comprobantes">
  <!-- Barra -->
  <div class="flex items-center gap-2 border-b border-white/10 px-3 py-2">
    <div class="min-w-0 flex-1">
      <div class="truncate text-sm font-medium text-white" title={file?.name}>{file?.name}</div>
      {#if files.length > 1}
        <div class="text-xs text-slate-400">{index + 1} de {files.length}</div>
      {/if}
    </div>
    {#if files.length > 1}
      <button class={btn} onclick={() => step(-1)} aria-label="Comprobante anterior" title="Anterior (←)">
        <Icon name="chevron-left" class="h-4 w-4" />
      </button>
      <button class={btn} onclick={() => step(1)} aria-label="Comprobante siguiente" title="Siguiente (→)">
        <Icon name="chevron-right" class="h-4 w-4" />
      </button>
    {/if}
    <button class={btn} onclick={openTab} disabled={!url} title="Abrir en una pestaña nueva">
      <Icon name="external-link" class="h-4 w-4" /><span class="hidden sm:inline">Abrir en pestaña</span>
    </button>
    <button class={btn} onclick={download} disabled={!url} title="Descargar">
      <Icon name="download" class="h-4 w-4" /><span class="hidden sm:inline">Descargar</span>
    </button>
    <button class={btn} onclick={onClose} aria-label="Cerrar visor" title="Cerrar (Esc)">
      <Icon name="close" class="h-4 w-4" />
    </button>
  </div>

  <!-- Contenido -->
  <div class="relative min-h-0 flex-1">
    {#if loading || !url}
      <div class="flex h-full items-center justify-center text-sm text-slate-400">
        {loading ? "Cargando…" : "No se pudo abrir el archivo."}
      </div>
    {:else if isPdf}
      <iframe src={url} title={file.name} class="h-full w-full border-0 bg-white"></iframe>
    {:else}
      <!-- Imagen: ajustada a la ventana; clic alterna con el tamaño real. -->
      <div class="h-full w-full overflow-auto {actualSize ? '' : 'flex items-center justify-center p-4'}">
        <button
          class="block {actualSize ? 'cursor-zoom-out' : 'h-full w-full cursor-zoom-in'}"
          onclick={() => (actualSize = !actualSize)}
          aria-label={actualSize ? "Ajustar a la ventana" : "Ver en tamaño real"}
        >
          <img
            src={url}
            alt={file.name}
            class={actualSize ? "max-w-none" : "mx-auto h-full w-full object-contain"}
          />
        </button>
      </div>
    {/if}
  </div>
</div>
