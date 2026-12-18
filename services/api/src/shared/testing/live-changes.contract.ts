import type { LiveChangesPort } from '../application/live/live-changes.port.js';
import { LiveLimitReachedError } from '../domain/errors/live.errors.js';

// Abre `count` lugares de un tema; cada uno de otro dueño si `owner` es una función.
function open(
  port: LiveChangesPort,
  count: number,
  topic: string | ((i: number) => string),
  owner: string | null | ((i: number) => string | null)
): (() => void)[] {
  return Array.from({ length: count }, (_, i) =>
    port.watch(
      typeof topic === 'function' ? topic(i) : topic,
      typeof owner === 'function' ? owner(i) : owner,
      () => undefined
    )
  );
}

// Contrato de `LiveChangesPort`: lo cumple la implementación en memoria y cualquier otra que venga.
export function liveChangesContract(label: string, make: () => LiveChangesPort): void {
  describe(`LiveChangesPort: ${label}`, () => {
    noticeCases(make);
    failingCases(make);
    releaseCases(make);
    limitCases(make);
    totalLimitCases(make);
  });
}

function noticeCases(make: () => LiveChangesPort): void {
  it('avisa a ese tema y no a otro', () => {
    const port = make();
    const calls: string[] = [];
    port.watch('order:a', null, () => calls.push('a'));
    port.watch('order:b', null, () => calls.push('b'));
    port.notify('order:a');

    expect(calls).toEqual(['a']);
  });

  it('avisa a varios en un mismo tema', () => {
    const port = make();
    let count = 0;
    port.watch('order:a', null, () => count++);
    port.watch('order:a', null, () => count++);
    port.notify('order:a');

    expect(count).toBe(2);
  });
}

function failingCases(make: () => LiveChangesPort): void {
  it('si un onChange lanza, notify no lanza y los demás reciben el aviso', () => {
    const port = make();
    let reached = false;
    port.watch('order:a', null, () => {
      throw new Error('página rota');
    });
    port.watch('order:a', null, () => (reached = true));

    expect(() => port.notify('order:a')).not.toThrow();
    expect(reached).toBe(true);
  });
}

function releaseCases(make: () => LiveChangesPort): void {
  it('soltar deja de avisar y libera el lugar', () => {
    const port = make();
    let count = 0;
    const [release] = [
      port.watch('order:a', null, () => count++),
      ...open(port, 9, 'order:a', null),
    ];
    release?.();
    port.notify('order:a');

    expect(count).toBe(0);
    expect(() => open(port, 1, 'order:a', null)).not.toThrow();
  });

  it('soltar dos veces libera un solo lugar', () => {
    const port = make();
    const releases = open(port, 10, 'order:a', null);
    releases[0]?.();
    releases[0]?.();
    open(port, 1, 'order:a', null);

    expect(() => open(port, 1, 'order:a', null)).toThrow(LiveLimitReachedError);
  });
}

function limitCases(make: () => LiveChangesPort): void {
  it('falla el 11.º de un tema', () => {
    const port = make();
    open(port, 10, 'order:a', null);

    expect(() => port.watch('order:a', null, () => undefined)).toThrow(LiveLimitReachedError);
    expect(() => port.watch('order:b', null, () => undefined)).not.toThrow();
  });

  it('falla el 21.º de una IP, de varios temas', () => {
    const port = make();
    open(port, 20, (i) => `order:${i}`, '1.2.3.4');

    expect(() => port.watch('order:x', '1.2.3.4', () => undefined)).toThrow(LiveLimitReachedError);
    expect(() => port.watch('order:x', '5.6.7.8', () => undefined)).not.toThrow();
  });
}

function totalLimitCases(make: () => LiveChangesPort): void {
  it('sin IP no cuenta el tope de IP', () => {
    const port = make();

    expect(() => open(port, 25, (i) => `order:${i}`, null)).not.toThrow();
  });

  it('falla el 501.º en total', () => {
    const port = make();
    open(
      port,
      500,
      (i) => `order:${i}`,
      (i) => `ip-${i}`
    );

    expect(() => port.watch('order:nuevo', 'ip-nueva', () => undefined)).toThrow(
      LiveLimitReachedError
    );
  });
}
