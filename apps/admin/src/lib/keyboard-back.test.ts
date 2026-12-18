import { afterEach, beforeEach, expect, it } from 'vitest';
import { isTextField, stepKeyboard, watchKeyboardBack, type KeyboardReading, type ViewportLike } from './keyboard-back';

class FakeViewport extends EventTarget implements ViewportLike {
  height = 800;
  width = 360;
  scale = 1;
  resizeTo(height: number): void {
    this.height = height;
    this.dispatchEvent(new Event('resize'));
  }
}

let viewport: FakeViewport;
let phone: boolean;
let stop: () => void;

beforeEach(() => {
  viewport = new FakeViewport();
  phone = true;
  stop = watchKeyboardBack({
    viewport,
    focused: () => document.activeElement,
    isPhone: () => phone,
  });
});

afterEach(() => {
  stop();
  document.body.replaceChildren();
});

function focused(tag: 'input' | 'textarea', type?: string): HTMLElement {
  const field = document.createElement(tag);
  if (type) field.setAttribute('type', type);
  document.body.append(field);
  field.focus();
  return field;
}

it('AO Keyboard open — el teclado se cierra con «atrás»: el campo pierde el foco y su texto se conserva', () => {
  const field = focused('textarea') as HTMLTextAreaElement;
  field.value = 'llamar antes';

  viewport.resizeTo(480);
  expect(document.activeElement).toBe(field);
  viewport.resizeTo(800);

  expect(document.activeElement).not.toBe(field);
  expect(field.value).toBe('llamar antes');
});

it('con el teclado abierto el campo conserva el foco', () => {
  const field = focused('input', 'text');

  viewport.resizeTo(480);
  viewport.resizeTo(470);

  expect(document.activeElement).toBe(field);
});

it('una baja de 150 px o menos no es un teclado', () => {
  const field = focused('input');

  viewport.resizeTo(650);
  viewport.resizeTo(800);

  expect(document.activeElement).toBe(field);
});

it('AO Checkbox touched — una casilla o una opción enfocadas no cuentan', () => {
  const checkbox = focused('input', 'checkbox');

  viewport.resizeTo(480);
  viewport.resizeTo(800);

  expect(document.activeElement).toBe(checkbox);
  expect(isTextField(checkbox)).toBe(false);
  expect(isTextField(focused('input', 'radio'))).toBe(false);
  expect(isTextField(focused('input', 'search'))).toBe(true);
});

it('con zoom no se hace nada: el alto no habla del teclado', () => {
  const field = focused('textarea');

  viewport.scale = 2;
  viewport.resizeTo(400);
  viewport.scale = 1;
  viewport.resizeTo(800);

  expect(document.activeElement).toBe(field);
});

it('al girar el teléfono (otro ancho) no se confunde con un teclado', () => {
  const field = focused('textarea');

  viewport.width = 800;
  viewport.resizeTo(360);
  viewport.resizeTo(360);

  expect(document.activeElement).toBe(field);
});

it('desde 768 px no se hace nada', () => {
  const field = focused('textarea');
  phone = false;

  viewport.resizeTo(480);
  viewport.resizeTo(800);

  expect(document.activeElement).toBe(field);
});

it('sin `visualViewport` no falla, y al parar deja de mirar', () => {
  expect(() => watchKeyboardBack({ viewport: null, focused: () => null, isPhone: () => true })()).not.toThrow();
  const field = focused('textarea');
  stop();

  viewport.resizeTo(480);
  viewport.resizeTo(800);

  expect(document.activeElement).toBe(field);
});

const reading = (over: Partial<KeyboardReading> = {}): KeyboardReading => ({
  height: 800,
  width: 360,
  scale: 1,
  typing: true,
  phone: true,
  ...over,
});
const START = { baseline: 800, width: 360, lowered: false };

it('stepKeyboard — baja más de 150 px: teclado abierto, sin quitar el foco; al volver, lo quita una vez', () => {
  const open = stepKeyboard(START, reading({ height: 480 }));
  const closed = stepKeyboard(open.state, reading({ height: 800 }));
  const later = stepKeyboard(closed.state, reading({ height: 800 }));

  expect([open.state.lowered, open.blur]).toEqual([true, false]);
  expect([closed.state.lowered, closed.blur]).toEqual([false, true]);
  expect(later.blur).toBe(false);
});

it('stepKeyboard — sin campo enfocado parte de cero con el alto de ahora', () => {
  const step = stepKeyboard({ baseline: 800, width: 360, lowered: true }, reading({ typing: false, height: 700 }));

  expect(step).toEqual({ state: { baseline: 700, width: 360, lowered: false }, blur: false });
});
