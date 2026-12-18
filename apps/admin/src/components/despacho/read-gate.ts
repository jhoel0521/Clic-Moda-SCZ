// Numera las lecturas y los pasos del tablero (D10). Una lectura que empezó antes del último paso guardado se
// descarta, y ninguna se aplica con un paso guardándose.

export class ReadGate {
  private counter = 0;
  private lastSaved = 0;
  private lastApplied = 0;
  private flying = 0;

  // Quien espera a que no quede ningún paso en vuelo (la lectura retenida).
  onFree: (() => void) | null = null;

  // Una lectura empieza: su número dice cuántos pasos se habían guardado.
  begin(): number {
    this.counter += 1;
    return this.counter;
  }

  // Un paso se guardó: toda lectura que empezó antes ya no sirve.
  saved(): void {
    this.counter += 1;
    this.lastSaved = this.counter;
  }

  // Una lectura se aplicó: las que empezaron antes ya no sirven, aunque lleguen después.
  applied(started: number): void {
    this.lastApplied = Math.max(this.lastApplied, started);
  }

  isStale(started: number): boolean {
    return started < this.lastSaved || started < this.lastApplied;
  }

  // Un paso sale hacia la API.
  hold(): void {
    this.flying += 1;
  }

  // Un paso terminó, con o sin éxito.
  free(): void {
    this.flying = Math.max(0, this.flying - 1);
    if (this.flying === 0) this.onFree?.();
  }

  get busy(): boolean {
    return this.flying > 0;
  }
}
