import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { closeSignal } from './close-signal.js';

type FakeResponse = EventEmitter & { destroyed: boolean; writableEnded: boolean };

function fakeResponse(state: Partial<FakeResponse> = {}): FakeResponse {
  return Object.assign(new EventEmitter(), { destroyed: false, writableEnded: false }, state);
}

describe('closeSignal', () => {
  it('se corta cuando la respuesta se cierra', () => {
    const response = fakeResponse();
    const signal = closeSignal(response as never);
    expect(signal.aborted).toBe(false);
    response.emit('close');
    expect(signal.aborted).toBe(true);
  });

  it('nace cortada si la respuesta ya estaba cerrada o destruida', () => {
    expect(closeSignal(fakeResponse({ destroyed: true }) as never).aborted).toBe(true);
    expect(closeSignal(fakeResponse({ writableEnded: true }) as never).aborted).toBe(true);
  });

  it('corta una sola vez aunque el evento se repita', () => {
    const response = fakeResponse();
    const signal = closeSignal(response as never);
    const onAbort = vi.fn();
    signal.addEventListener('abort', onAbort);
    response.emit('close');
    response.emit('close');
    expect(onAbort).toHaveBeenCalledTimes(1);
  });
});
