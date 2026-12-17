import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { LiveLimitReachedError } from '../../domain/errors/live.errors.js';
import { LocalLiveChanges } from './local-live-changes.js';
import { liveStream, MAX_AGE_MS, PING_MS } from './live-stream.js';

interface Open {
  messages: MessageEvent[];
  completed: () => boolean;
  stop: () => void;
}

function listen(stream: Observable<MessageEvent>): Open {
  const messages: MessageEvent[] = [];
  let done = false;
  const subscription = stream.subscribe({
    next: (message) => messages.push(message),
    complete: () => (done = true),
  });
  return { messages, completed: () => done, stop: () => subscription.unsubscribe() };
}

const input = (signal: AbortSignal, owner: string | null = null) => ({
  topic: 'order:1',
  owner,
  signal,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('liveStream', () => {
  it('cada mensaje es { type, data: "" }, también ping, y ready va primero', () => {
    const changes = new LocalLiveChanges();
    const open = listen(liveStream(changes, input(new AbortController().signal)));
    changes.notify('order:1');
    vi.advanceTimersByTime(PING_MS);

    expect(open.messages).toEqual([
      { type: 'ready', data: '' },
      { type: 'changed', data: '' },
      { type: 'ping', data: '' },
    ]);
  });
});

describe('liveStream: señales', () => {
  it('LU Quiet order: en 60 s hay al menos dos señales de vida y ningún aviso de cambio', () => {
    const changes = new LocalLiveChanges();
    const open = listen(liveStream(changes, input(new AbortController().signal)));
    vi.advanceTimersByTime(60_000);

    const types = open.messages.map((message) => message.type);
    expect(types.filter((type) => type === 'ping').length).toBeGreaterThanOrEqual(2);
    expect(types).not.toContain('changed');
  });

  it('avisa con cada aviso del tema y no con el de otro', () => {
    const changes = new LocalLiveChanges();
    const open = listen(liveStream(changes, input(new AbortController().signal)));
    changes.notify('order:2');
    changes.notify('order:1');
    changes.notify('order:1');

    expect(open.messages.map((message) => message.type)).toEqual(['ready', 'changed', 'changed']);
  });
});

describe('liveStream: vida y lugar', () => {
  it('LU Connection reaches its age limit: se cierra a los 30 minutos y libera el lugar', () => {
    const changes = new LocalLiveChanges();
    const open = listen(liveStream(changes, input(new AbortController().signal)));
    vi.advanceTimersByTime(MAX_AGE_MS);

    expect(open.completed()).toBe(true);
    expect(fillTopic(changes, 10)).toBe('ok');
  });
});

describe('liveStream: lugar', () => {
  it('sin lugar lanza antes de devolver el flujo', () => {
    const changes = new LocalLiveChanges();
    fillTopic(changes, 10);

    expect(() => liveStream(changes, input(new AbortController().signal))).toThrow(
      LiveLimitReachedError
    );
  });

  it('con el AbortSignal ya abortado devuelve un flujo vacío sin tomar lugar', () => {
    const changes = new LocalLiveChanges();
    const open = listen(liveStream(changes, input(AbortSignal.abort())));

    expect(open.messages).toEqual([]);
    expect(open.completed()).toBe(true);
    expect(fillTopic(changes, 10)).toBe('ok');
  });

  it('si se aborta antes de suscribirse, suelta el lugar', () => {
    const changes = new LocalLiveChanges();
    const controller = new AbortController();
    liveStream(changes, input(controller.signal));
    controller.abort();

    expect(fillTopic(changes, 10)).toBe('ok');
  });
});

describe('liveStream: un solo lugar', () => {
  it('el abort después de cerrar la suscripción no libera un segundo lugar', () => {
    const changes = new LocalLiveChanges();
    const controller = new AbortController();
    listen(liveStream(changes, input(controller.signal))).stop();
    fillTopic(changes, 9);
    controller.abort();

    expect(fillTopic(changes, 1)).toBe('ok');
    expect(fillTopic(changes, 1)).toBe('full');
  });
});

// Toma `count` lugares del tema `order:1`; dice si entraron todos o si se llenó.
function fillTopic(changes: LocalLiveChanges, count: number): 'ok' | 'full' {
  try {
    for (let i = 0; i < count; i++) changes.watch('order:1', null, () => undefined);
    return 'ok';
  } catch (error) {
    if (error instanceof LiveLimitReachedError) return 'full';
    throw error;
  }
}
