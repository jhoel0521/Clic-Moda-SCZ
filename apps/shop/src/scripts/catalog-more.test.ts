import { describe, expect, it } from 'vitest';
import {
  AUTO_LOAD_LIMIT,
  earlierPages,
  endText,
  nextHrefIn,
  pageFromHref,
  pageUrlFor,
  readSaved,
  shouldAutoLoad,
  statusText,
  totalIn,
  type Queryable,
} from './catalog-more';

// Un documento de mentira: responde a `querySelector` con los atributos que se le dan por selector.
const doc = (found: Record<string, Record<string, string>>): Queryable => ({
  querySelector: (selector) => {
    const attrs = found[selector];
    return attrs ? { getAttribute: (name) => attrs[name] ?? null } : null;
  },
});

function textCases(): void {
  it('statusText(6, 30, 30) da «Se agregaron 6 modelos. Ves 30 de 30.»', () => {
    expect(statusText(6, 30, 30)).toBe('Se agregaron 6 modelos. Ves 30 de 30.');
  });

  it('con un solo modelo agregado usa el singular', () => {
    expect(statusText(1, 25, 25)).toBe('Se agregó 1 modelo. Ves 25 de 25.');
  });

  it('endText(30) da «Viste los 30 modelos.»', () => {
    expect(endText(30)).toBe('Viste los 30 modelos.');
  });
}

function autoLoadCases(): void {
  it('shouldAutoLoad da true con 0, 1 y 2 cargas automáticas y false con 3', () => {
    expect([0, 1, 2].map(shouldAutoLoad)).toEqual([true, true, true]);
    expect(shouldAutoLoad(3)).toBe(false);
    expect(AUTO_LOAD_LIMIT).toBe(3);
  });
}

function pageCases(): void {
  it("pageFromHref('/catalogo?categoria=botas&pagina=3') da 3", () => {
    expect(pageFromHref('/catalogo?categoria=botas&pagina=3')).toBe(3);
  });

  it('sin número de página, o con uno inválido, da 1', () => {
    expect(pageFromHref('/catalogo')).toBe(1);
    expect(pageFromHref('/catalogo?pagina=abc')).toBe(1);
    expect(pageFromHref('/catalogo?pagina=-2')).toBe(1);
  });
}

function readCases(): void {
  it('nextHrefIn lee el href del enlace siguiente y da null si el fragmento no lo trae', () => {
    const withNext = doc({ '[data-next]': { href: '/catalogo?pagina=2' } });

    expect(nextHrefIn(withNext)).toBe('/catalogo?pagina=2');
    expect(nextHrefIn(doc({}))).toBeNull();
  });

  it('totalIn lee data-total y da null si falta o no es un número', () => {
    expect(totalIn(doc({ '[data-total]': { 'data-total': '30' } }))).toBe(30);
    expect(totalIn(doc({}))).toBeNull();
    expect(totalIn(doc({ '[data-total]': { 'data-total': 'x' } }))).toBeNull();
  });
}

function restoreCases(): void {
  it('readSaved lee desde dónde empezó la visita y el scroll, y rechaza lo demás', () => {
    expect(readSaved({ from: 1, scrollY: 2000 })).toEqual({ from: 1, scrollY: 2000 });
    for (const bad of [null, {}, { from: 0, scrollY: 1 }, { from: 1.5, scrollY: 1 }, { from: 1 }]) {
      expect(readSaved(bad)).toBeNull();
    }
  });

  it('pageUrlFor cambia la página y conserva los filtros, en la página o en el fragmento', () => {
    const href = '/catalogo?categoria=botas&pagina=3';

    expect(pageUrlFor(href, 2)).toBe('/catalogo?categoria=botas&pagina=2');
    expect(pageUrlFor(href, 1)).toBe('/catalogo?categoria=botas');
    expect(pageUrlFor(href, 2, true)).toBe('/catalogo/mas?categoria=botas&pagina=2');
    expect(pageUrlFor('/catalogo?pagina=3', 1, true)).toBe('/catalogo/mas');
  });

  it('earlierPages lista las páginas que faltan arriba', () => {
    expect(earlierPages(1, 3)).toEqual([1, 2]);
    expect(earlierPages(2, 2)).toEqual([]);
    expect(earlierPages(3, 2)).toEqual([]);
  });
}

describe('catalog-more: volver al catálogo', restoreCases);
describe('catalog-more: textos', textCases);
describe('catalog-more: cargas automáticas', autoLoadCases);
describe('catalog-more: página de una URL', pageCases);
describe('catalog-more: lectura del fragmento', readCases);
