// La página del pedido se vuelve a pedir sola mientras el pedido siga abierto, como picker.ts: con fetch y
// reemplazando solo el contenido de los bloques data-live, sin recargar y sin mover el foco. Sin JavaScript
// queda el enlace «Actualizar estado».
export const REFRESH_MS = 10_000;
const OPEN_STATUSES = ['RESERVING', 'RESERVED', 'CONFIRMING'];

// Lo que el refresco necesita del navegador; las pruebas pasan uno falso.
export interface LiveEnv {
  visible(): boolean;
  currentStatus(): string | null;
  /** El HTML de la misma página; falla si la respuesta no es buena. */
  load(): Promise<string>;
  /** Reemplaza los bloques data-live y devuelve el estado de la página nueva (null si no lo trae). */
  swap(html: string): string | null;
  onVisible(callback: () => void): void;
}

const isOpen = (status: string | null): boolean =>
  status !== null && OPEN_STATUSES.includes(status);

// El ciclo de lectura: un temporizador que se detiene solo cuando el pedido llega a un estado final.
function createLoop(env: LiveEnv, everyMs: number) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let busy = false;
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const refresh = async (): Promise<void> => {
    if (busy || !env.visible()) return;
    busy = true;
    try {
      const status = env.swap(await env.load());
      if (status !== null && !isOpen(status)) stop();
    } catch {
      // Sin red o con un error del servidor: se conserva lo que se ve y se intenta en el próximo ciclo.
    }
    busy = false;
  };
  const start = (): void => {
    stop();
    timer = setInterval(() => void refresh(), everyMs);
  };
  return { refresh, start, running: () => timer !== null };
}

export function startOrderLive(env: LiveEnv, everyMs = REFRESH_MS): void {
  if (!isOpen(env.currentStatus())) return;
  const loop = createLoop(env, everyMs);
  loop.start();
  env.onVisible(() => {
    if (!loop.running()) return;
    void loop.refresh();
    loop.start();
  });
}

// Copia el contenido de cada bloque data-live de la página nueva si cambió: lo que no cambia no se toca,
// así un enlace con el foco sigue siendo el mismo. El estado viaja en el atributo data-status del bloque.
function swapBlocks(fresh: Document): string | null {
  document.querySelectorAll<HTMLElement>('[data-live]').forEach((block) => {
    const next = fresh.querySelector(`[data-live="${block.dataset.live ?? ''}"]`);
    if (!next) return;
    const status = next.getAttribute('data-status');
    if (status) block.setAttribute('data-status', status);
    if (block.innerHTML !== next.innerHTML) block.innerHTML = next.innerHTML;
  });
  return fresh.querySelector('[data-status]')?.getAttribute('data-status') ?? null;
}

async function loadPage(): Promise<string> {
  const response = await fetch(location.href, {
    headers: { Accept: 'text/html' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudo leer el pedido');
  return response.text();
}

export function initOrderLive(): void {
  startOrderLive({
    visible: () => document.visibilityState === 'visible',
    currentStatus: () =>
      document.querySelector('[data-status]')?.getAttribute('data-status') ?? null,
    load: loadPage,
    swap: (html) => swapBlocks(new DOMParser().parseFromString(html, 'text/html')),
    onVisible: (callback) =>
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') callback();
      }),
  });
}
