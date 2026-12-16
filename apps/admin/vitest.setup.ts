import '@testing-library/jest-dom/vitest';

// jsdom no implementa <dialog> modal: se simula lo justo para que las hojas se abran y se cierren.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

// jsdom no trae `scrollIntoView`: las pruebas lo sustituyen por una función vacía.
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

// jsdom no trae `ResizeObserver` ni `matchMedia`: Base UI (desplegables, menús) los usa para colocar las listas.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;
