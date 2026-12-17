// La página del pedido se vuelve a pedir sola mientras el pedido pueda cambiar, como picker.ts: con fetch y
// reemplazando solo el contenido de los bloques data-live, sin recargar y sin mover el foco. Sin JavaScript
// queda el enlace «Actualizar estado». Qué es un estado final lo dice el servidor en `data-final`.
// Cada 10 s sin conexión en vivo lista; cada 60 s con ella (D7). La conexión vive en live-connection.ts.
import {
  createLiveConnection,
  type ConnectionHandlers,
  type LiveConnection,
} from './live-connection';

export const REFRESH_MS = 10_000;
export const SLOW_REFRESH_MS = 60_000;
export const LIVE_NOTE = 'Esta página se actualiza sola';
/** Una lectura que tarda más se da por fallida: con mala señal no debe dejar la página sin leer para siempre. */
export const LOAD_TIMEOUT_MS = 15_000;
export const OFFLINE_NOTE = 'Sin conexión. Seguimos intentando';

// Lo que el guion necesita del navegador; las pruebas pasan uno falso.
export interface LiveEnv {
  visible(): boolean;
  /** El estado de lo que se ve ahora es final. */
  isFinal(): boolean;
  /** El HTML de la misma página; `null` si el pedido ya no existe (404); falla con cualquier otra respuesta mala. */
  load(): Promise<string | null>;
  /** Reemplaza los bloques data-live y dice si el estado de la página nueva es final. */
  swap(html: string): boolean;
  /** Escribe el texto de actualización; vacío lo quita. */
  note(text: string): void;
  onVisibility(callback: (visible: boolean) => void): void;
  connect(handlers: ConnectionHandlers): LiveConnection;
}

// Una lectura a la vez. Un aviso que llega durante una lectura pide otra al terminar.
class Reader {
  private busy = false;
  private again = false;
  private ended = false;

  constructor(
    private readonly env: LiveEnv,
    private readonly onEnd: () => void
  ) {}

  isEnded(): boolean {
    return this.ended;
  }

  // `queue`: si hay una lectura en curso, hacer otra al terminar (avisos); el temporizador no la pide.
  async read(queue: boolean): Promise<void> {
    if (this.ended || !this.env.visible()) return;
    if (this.busy) {
      this.again = this.again || queue;
      return;
    }
    this.busy = true;
    do {
      this.again = false;
      await this.once();
    } while (this.again && !this.ended && this.env.visible());
    this.busy = false;
  }

  private end(): void {
    this.ended = true;
    this.env.note('');
    this.onEnd();
  }

  private async once(): Promise<void> {
    try {
      const html = await this.env.load();
      const final = html === null || this.env.swap(html);
      if (final) this.end();
      else this.env.note(LIVE_NOTE);
    } catch {
      // Sin red o con un error del servidor: se conserva lo que se ve y se intenta en el próximo ciclo.
      this.env.note(OFFLINE_NOTE);
    }
  }
}

// El temporizador de lectura: 10 s sin conexión lista, 60 s con ella.
function createPacer(tick: () => void) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let slow = false;
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const start = (): void => {
    stop();
    timer = setInterval(tick, slow ? SLOW_REFRESH_MS : REFRESH_MS);
  };
  const setSlow = (value: boolean): void => {
    slow = value;
    if (timer !== null) start();
  };
  return { start, stop, setSlow };
}

// Junta la lectura, su ritmo y la conexión. `run` los pone en marcha y `pause` los detiene (pestaña oculta).
function wire(env: LiveEnv) {
  let connection: LiveConnection | null = null;
  const pacer = createPacer(() => void reader.read(false));
  const reader = new Reader(env, () => {
    pacer.stop();
    connection?.stop();
  });
  connection = env.connect({
    ready: () => void reader.read(true),
    changed: () => void reader.read(true),
    pace: pacer.setSlow,
  });
  const run = (): void => {
    pacer.start();
    connection?.start();
  };
  const pause = (): void => {
    pacer.stop();
    pacer.setSlow(false);
    connection?.stop();
  };
  return { reader, run, pause };
}

export function startOrderLive(env: LiveEnv): void {
  if (env.isFinal()) {
    env.note('');
    return;
  }
  const { reader, run, pause } = wire(env);
  env.note(LIVE_NOTE);
  if (env.visible()) run();
  env.onVisibility((visible) => {
    if (reader.isEnded()) return;
    if (visible) {
      void reader.read(true);
      run();
    } else {
      pause();
    }
  });
}

const FINAL_ATTRS = ['data-status', 'data-final'] as const;
const isFinalIn = (root: ParentNode): boolean =>
  root.querySelector('[data-final]')?.getAttribute('data-final') === 'true';

// Copia el contenido de cada bloque data-live de la página nueva si cambió: lo que no cambia no se toca,
// así un enlace con el foco sigue siendo el mismo. El estado viaja en los atributos del bloque.
function swapBlocks(fresh: Document): boolean {
  document.querySelectorAll<HTMLElement>('[data-live]').forEach((block) => {
    const next = fresh.querySelector(`[data-live="${block.dataset.live ?? ''}"]`);
    if (!next) return;
    for (const name of FINAL_ATTRS) {
      const value = next.getAttribute(name);
      if (value !== null) block.setAttribute(name, value);
    }
    if (block.innerHTML !== next.innerHTML) block.innerHTML = next.innerHTML;
  });
  return isFinalIn(fresh);
}

async function loadPage(): Promise<string | null> {
  const response = await fetch(location.href, {
    headers: { Accept: 'text/html' },
    cache: 'no-store',
    signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('No se pudo leer el pedido');
  return response.text();
}

export function initOrderLive(): void {
  const note = document.querySelector<HTMLElement>('[data-live-note]');
  const url = note?.dataset.liveUrl ?? '';
  startOrderLive({
    visible: () => document.visibilityState === 'visible',
    isFinal: () => isFinalIn(document),
    load: loadPage,
    swap: (html) => swapBlocks(new DOMParser().parseFromString(html, 'text/html')),
    note: (text) => {
      if (note) note.textContent = text;
    },
    onVisibility: (callback) =>
      document.addEventListener('visibilitychange', () =>
        callback(document.visibilityState === 'visible')
      ),
    connect: (handlers) =>
      url
        ? createLiveConnection(
            { open: (address) => new EventSource(address), random: Math.random },
            url,
            handlers
          )
        : { start: () => undefined, stop: () => undefined },
  });
}
