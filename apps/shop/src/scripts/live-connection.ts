// La conexión en vivo de la página del pedido (D7): abre `EventSource`, escucha `ready`, `changed` y `ping`
// y decide cuándo abrir otra. Nunca hay dos a la vez y el reintento propio del navegador no actúa: ante
// cualquier `error` se cierra y este módulo decide. `order-live.ts` solo cambia su ritmo de lectura.
export const SILENCE_MS = 60_000;
// Una conexión que dio `ready` y llevaba al menos esto se cerró de forma sana (la API las cierra a los 30 min).
export const HEALTHY_MS = 60_000;
export const RENEW_MAX_MS = 5_000;
export const RETRY_MS = 30_000;
export const RETRY_JITTER_MS = 5_000;

// Lo que se usa de `EventSource`; las pruebas pasan uno falso.
export interface Source {
  addEventListener(type: 'ready' | 'changed' | 'ping' | 'error', listener: () => void): void;
  close(): void;
}

export interface ConnectionEnv {
  open(url: string): Source;
  /** Un número de 0 (incluido) a 1 (excluido). */
  random(): number;
}

export interface ConnectionHandlers {
  /** La conexión quedó lista: hay que leer el pedido una vez. */
  ready(): void;
  /** La API avisa que algo cambió. */
  changed(): void;
  /** `true` con una conexión lista (leer cada 60 s); `false` sin ella (leer cada 10 s). */
  pace(withConnection: boolean): void;
}

export interface LiveConnection {
  start(): void;
  stop(): void;
}

type Timer = ReturnType<typeof setTimeout>;

class Connection implements LiveConnection {
  private source: Source | null = null;
  private readyAt: number | null = null;
  private silence: Timer | null = null;
  private reopen: Timer | null = null;

  constructor(
    private readonly env: ConnectionEnv,
    private readonly url: string,
    private readonly handlers: ConnectionHandlers
  ) {}

  start(): void {
    if (this.source === null && this.reopen === null) this.open();
  }

  stop(): void {
    this.clearReopen();
    this.closeSource();
  }

  private clearReopen(): void {
    if (this.reopen !== null) clearTimeout(this.reopen);
    this.reopen = null;
  }

  private closeSource(): void {
    if (this.silence !== null) clearTimeout(this.silence);
    this.silence = null;
    this.source?.close();
    this.source = null;
    this.readyAt = null;
  }

  private reopenIn(ms: number): void {
    this.clearReopen();
    this.reopen = setTimeout(() => this.open(), ms);
  }

  // Cualquier señal renueva el plazo de silencio.
  private heard(): void {
    if (this.silence !== null) clearTimeout(this.silence);
    this.silence = setTimeout(() => this.lost(true), SILENCE_MS);
  }

  // Cierra la conexión y decide: una sana se renueva en 0 a 5 s sin cambiar el ritmo; otra, a los 30 s y leyendo cada 10.
  private lost(silent: boolean): void {
    const healthy = !silent && this.readyAt !== null && Date.now() - this.readyAt >= HEALTHY_MS;
    this.closeSource();
    if (healthy) {
      this.reopenIn(this.env.random() * RENEW_MAX_MS);
    } else {
      this.handlers.pace(false);
      this.reopenIn(RETRY_MS + this.env.random() * RETRY_JITTER_MS);
    }
  }

  private open(): void {
    this.clearReopen();
    this.closeSource();
    const mine = this.env.open(this.url);
    this.source = mine;
    this.heard();
    this.listen(mine);
  }

  // Un mensaje de una conexión que ya se cerró no hace nada.
  private listen(mine: Source): void {
    const on = (action: () => void) => (): void => {
      if (this.source === mine) action();
    };
    mine.addEventListener(
      'ready',
      on(() => this.onReady())
    );
    mine.addEventListener(
      'changed',
      on(() => this.onChanged())
    );
    mine.addEventListener(
      'ping',
      on(() => this.heard())
    );
    mine.addEventListener(
      'error',
      on(() => this.lost(false))
    );
  }

  private onReady(): void {
    this.heard();
    this.readyAt = Date.now();
    this.handlers.pace(true);
    this.handlers.ready();
  }

  private onChanged(): void {
    this.heard();
    this.handlers.changed();
  }
}

export function createLiveConnection(
  env: ConnectionEnv,
  url: string,
  handlers: ConnectionHandlers
): LiveConnection {
  return new Connection(env, url, handlers);
}
