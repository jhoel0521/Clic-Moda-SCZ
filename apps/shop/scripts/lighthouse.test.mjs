// Pruebas de las funciones puras del script de Lighthouse. Se corren a mano (el hook solo corre Vitest):
//   node --test apps/shop/scripts/lighthouse.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkBudget, localDate, median, parseArgs, summarize } from './lighthouse.mjs';

const run = (performance, lcp, over = {}) => ({
  performance,
  accessibility: 100,
  seo: 100,
  lcp,
  cls: 0,
  ...over,
});
const GOOD = run(95, 2);

function medianCases() {
  it('median([3, 1, 2]) da 2', () => {
    assert.equal(median([3, 1, 2]), 2);
  });

  it('con cantidad par promedia los dos del medio', () => {
    assert.equal(median([4, 1, 3, 2]), 2.5);
  });
}

function summarizeCases() {
  it('da la mediana de cada métrica por separado, no la de una corrida', () => {
    const summary = summarize([run(80, 3.0), run(95, 2.0), run(90, 2.4)]);
    assert.equal(summary.performance, 90);
    assert.equal(summary.lcp, 2.4);
  });

  it('resume las cinco métricas', () => {
    const keys = Object.keys(summarize([GOOD, GOOD, GOOD])).sort();
    assert.deepEqual(keys, ['accessibility', 'cls', 'lcp', 'performance', 'seo']);
  });
}

function budgetFailCases() {
  it('falla con rendimiento 89', () => {
    assert.equal(checkBudget('/catalogo', run(89, 2)).length, 1);
  });

  it('falla con CLS 0,11', () => {
    assert.equal(checkBudget('/catalogo', run(95, 2, { cls: 0.11 })).length, 1);
  });

  it('falla con LCP 2,6', () => {
    assert.equal(checkBudget('/p/stiletto-luna', run(95, 2.6)).length, 1);
  });

  it('falla con accesibilidad o SEO bajo 95', () => {
    assert.equal(checkBudget('/catalogo', run(95, 2, { accessibility: 94 })).length, 1);
    assert.equal(checkBudget('/catalogo', run(95, 2, { seo: 94 })).length, 1);
  });
}

function budgetPassCases() {
  it('pasa con rendimiento 90, CLS 0,1 y LCP 2,5', () => {
    assert.deepEqual(checkBudget('/catalogo', run(90, 2.5, { cls: 0.1 })), []);
  });

  it('ignora la portada (/), aunque no cumpla', () => {
    assert.deepEqual(checkBudget('/', run(40, 9, { cls: 0.9 })), []);
  });
}

function argsCases() {
  it('lee --base, --nombre, --puerta y las rutas', () => {
    const argv = ['--base', 'http://x:1', '--nombre', 'puerta', '--puerta', '/catalogo', '/'];
    assert.deepEqual(parseArgs(argv), {
      base: 'http://x:1',
      nombre: 'puerta',
      puerta: true,
      paths: ['/catalogo', '/'],
    });
  });

  it('sin rutas usa las tres de la medición y rechaza una opción desconocida', () => {
    assert.equal(parseArgs([]).paths.length, 3);
    assert.throws(() => parseArgs(['--otra']), /desconocida/);
  });

  it('la fecha del archivo es local, AAAA-MM-DD', () => {
    assert.equal(localDate(new Date(2026, 11, 5, 23, 59)), '2026-12-05');
  });
}

describe('median y summarize', () => {
  medianCases();
  summarizeCases();
});
describe('checkBudget', () => {
  budgetFailCases();
  budgetPassCases();
});
describe('opciones y fecha', argsCases);
