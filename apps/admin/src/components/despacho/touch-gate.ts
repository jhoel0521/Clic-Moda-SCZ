// Un toque «en curso» (D10): desde que baja el dedo hasta que sube, más 200 ms tras el último desplazamiento, y
// nunca más de 3 s. Mientras dura, una lectura del tablero espera: así las tarjetas no se mueven bajo el dedo.

export const SCROLL_QUIET_MS = 200;
export const TOUCH_MAX_MS = 3000;
// `pointerup` y `touchend` llegan antes que `click`: se espera un poco para que el `click` entre primero.
export const RELEASE_DELAY_MS = 50;

type Timer = ReturnType<typeof setTimeout>;

export class TouchGate {
  private down = false;
  private scrolling = false;
  private maxTimer: Timer | null = null;
  private quietTimer: Timer | null = null;
  private releaseTimer: Timer | null = null;
  private releasing = false;

  // Quien espera a que el toque termine (la lectura retenida).
  onFree: (() => void) | null = null;

  get busy(): boolean {
    return this.down || this.scrolling || this.releasing;
  }

  // `touchstart` y `pointerdown` llegan juntos: el segundo no reinicia nada.
  press(): void {
    this.cancelRelease();
    if (this.down) return;
    this.down = true;
    this.armMax();
  }

  // El dedo sube: sigue ocupado `RELEASE_DELAY_MS` más, y un `press()` en ese tiempo cancela la espera.
  release(): void {
    this.down = false;
    this.cancelRelease();
    this.releasing = true;
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      this.releasing = false;
      this.settle();
    }, RELEASE_DELAY_MS);
  }

  scrolled(): void {
    this.scrolling = true;
    this.armMax();
    if (this.quietTimer) clearTimeout(this.quietTimer);
    this.quietTimer = setTimeout(() => {
      this.quietTimer = null;
      this.scrolling = false;
      this.settle();
    }, SCROLL_QUIET_MS);
  }

  // Salir de la pestaña termina el toque: el teléfono no siempre avisa que el dedo se levantó.
  leave(): void {
    this.forceEnd();
  }

  dispose(): void {
    this.clearTimers();
    this.onFree = null;
  }

  private armMax(): void {
    if (this.maxTimer) return;
    this.maxTimer = setTimeout(() => this.forceEnd(), TOUCH_MAX_MS);
  }

  private settle(): void {
    if (this.busy) return;
    this.clearTimers();
    this.onFree?.();
  }

  private cancelRelease(): void {
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
    this.releasing = false;
  }

  private forceEnd(): void {
    this.down = false;
    this.scrolling = false;
    this.cancelRelease();
    this.settle();
  }

  private clearTimers(): void {
    if (this.maxTimer) clearTimeout(this.maxTimer);
    if (this.quietTimer) clearTimeout(this.quietTimer);
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
    this.maxTimer = null;
    this.quietTimer = null;
  }
}
