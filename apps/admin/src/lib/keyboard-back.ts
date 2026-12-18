// Cerrar el teclado con «atrás» en Android (D11). El campo queda con foco y la barra de la acción y el menú, que se
// ocultan mientras se escribe, no vuelven. Si el alto visible había bajado más de 150 px con un campo de texto
// enfocado y vuelve, se le quita el foco. Lo escrito se conserva.

const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'];

export const KEYBOARD_DROP = 150;

// Los campos donde se escribe: las casillas y las opciones no cuentan, reciben el foco al tocarlas.
export const isTextField = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && !NOT_TEXT.includes(element.type));

export interface ViewportLike extends EventTarget {
  height: number;
  width: number;
  scale: number;
}

export interface KeyboardEnv {
  viewport: ViewportLike | null;
  focused: () => Element | null;
  isPhone: () => boolean;
}

// Lo que se recuerda entre una lectura y la siguiente: el alto sin teclado, el ancho y si ya bajó.
export interface KeyboardState {
  baseline: number;
  width: number;
  lowered: boolean;
}

export interface KeyboardReading {
  height: number;
  width: number;
  scale: number;
  typing: boolean; // hay un campo de texto con foco
  phone: boolean; // por debajo de 768 px
}

export interface KeyboardStep {
  state: KeyboardState;
  blur: boolean;
}

// Un cambio del alto visible. Otro ancho es girar el teléfono, y con zoom el alto no habla del teclado: en esos
// casos, y sin campo enfocado, se parte de cero. Con un campo, si el alto bajó más de 150 px el teclado está abierto;
// si ya había bajado y vuelve, el teclado se cerró y hay que quitar el foco.
export function stepKeyboard(state: KeyboardState, now: KeyboardReading): KeyboardStep {
  const fresh: KeyboardStep = { state: { baseline: now.height, width: now.width, lowered: false }, blur: false };
  if (!now.phone || now.scale !== 1 || now.width !== state.width || !now.typing) return fresh;
  const open = state.baseline - now.height > KEYBOARD_DROP;
  return { state: { ...state, lowered: open }, blur: !open && state.lowered };
}

// Empieza a mirar el alto visible; devuelve cómo dejar de hacerlo.
export function watchKeyboardBack(env: KeyboardEnv): () => void {
  const { viewport } = env;
  if (!viewport) return () => undefined;
  let state: KeyboardState = { baseline: viewport.height, width: viewport.width, lowered: false };
  const onResize = () => {
    const field = env.focused();
    const { height, width, scale } = viewport;
    const step = stepKeyboard(state, { height, width, scale, typing: isTextField(field), phone: env.isPhone() });
    state = step.state;
    if (step.blur && isTextField(field)) field.blur();
  };
  viewport.addEventListener('resize', onResize);
  return () => viewport.removeEventListener('resize', onResize);
}

const PHONE = '(max-width: 767.98px)';

export function startKeyboardBack(win: Window = window): () => void {
  return watchKeyboardBack({
    viewport: win.visualViewport,
    focused: () => win.document.activeElement,
    isPhone: () => win.matchMedia(PHONE).matches,
  });
}
