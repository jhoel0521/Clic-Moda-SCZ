import { describe, expect, it } from 'vitest';
import { linksFor, splitNav } from './nav';
import type { Session } from './session';

const link = (href: string, priority?: number) => ({ href, priority });
const hrefs = (links: { href: string }[]) => links.map((l) => l.href);

function fewCases() {
  it('con 5 enlaces o menos muestra todos en su orden y no hay «Más»', () => {
    const links = [link('/a', 3), link('/b', 1), link('/c'), link('/d', 2)];

    expect(splitNav(links)).toEqual({ visible: links, more: [] });
    expect(splitNav([...links, link('/e')]).more).toEqual([]);
  });
}

function manyCases() {
  it('con 7 enlaces deja 4 por prioridad y el resto en «Más»', () => {
    const links = [link('/inicio'), link('/cat', 3), link('/inv', 2), link('/ped', 1), link('/cu', 4), link('/img')];
    const { visible, more } = splitNav([...links, link('/conf')]);

    expect(hrefs(visible)).toEqual(['/ped', '/inv', '/cat', '/cu']);
    expect(hrefs(more)).toEqual(['/inicio', '/img', '/conf']);
  });

  it('los enlaces sin prioridad conservan su orden', () => {
    const links = ['/1', '/2', '/3', '/4', '/5', '/6'].map((href) => link(href));

    expect(hrefs(splitNav(links).more)).toEqual(['/5', '/6']);
  });

  it('no depende de un número fijo: con 12 enlaces y max 5 hay 4 visibles y 8 en «Más»', () => {
    const links = Array.from({ length: 12 }, (_, i) => link(`/${i}`, i));
    const { visible, more } = splitNav(links, 5);

    expect([visible.length, more.length]).toEqual([4, 8]);
    expect(splitNav(links, 8).visible).toHaveLength(7);
  });

  it('no cambia la lista recibida', () => {
    const links = [link('/a', 2), link('/b', 1), link('/c'), link('/d'), link('/e'), link('/f')];
    splitNav(links);

    expect(hrefs(links)).toEqual(['/a', '/b', '/c', '/d', '/e', '/f']);
  });
}

const as = (role: Session['user']['roles'][number]): Session => ({
  token: 'jwt',
  user: { id: 'u1', email: 'a@b.c', name: 'Ana', roles: [role] },
  renewedAt: Date.now(),
});

const phoneMenu = (role: Session['user']['roles'][number]) => splitNav(linksFor(as(role)));
const labels = (links: { label: string }[]) => links.map((l) => l.label);

function simulatorCases() {
  it('SIM Manager menu on a phone — los 4 enlaces visibles no incluyen «Simulador», que va en «Más»', () => {
    const { visible, more } = phoneMenu('GERENTE');

    expect(visible).toHaveLength(4);
    expect(labels(visible)).not.toContain('Simulador');
    expect(labels(more)).toContain('Simulador');
  });
}

function dispatchLinkCases() {
  it('DB The board has three columns and one tap per step — «Despacho» lleva a /despacho y va antes que «Pedidos»', () => {
    const all = linksFor(as('GERENTE'));

    expect(all.find((link) => link.label === 'Despacho')?.href).toBe('/despacho');
    expect(labels(all).indexOf('Despacho')).toBeLessThan(labels(all).indexOf('Pedidos'));
  });
}

function roleCases() {
  it('CB Menu by role — Atención y el Gerente ven Casos, Pedidos, Despacho, Inventario y «Más», con Clientas dentro', () => {
    for (const role of ['ATENCION', 'GERENTE'] as const) {
      const { visible, more } = phoneMenu(role);

      expect(labels(visible), role).toEqual(['Casos', 'Pedidos', 'Despacho', 'Inventario']);
      expect(labels(more), role).toContain('Clientas');
    }
  });

  it('CB Menu by role — Despacho ve Inicio, Despacho, Pedidos, Inventario y Categorías, sin Casos ni «Más»', () => {
    const { visible, more } = phoneMenu('DESPACHO');

    expect(labels(visible)).toEqual(['Inicio', 'Despacho', 'Pedidos', 'Inventario', 'Categorías']);
    expect(more).toEqual([]);
  });

  it('AT Attention opens the screen — «Agente» solo lo ve el Gerente', () => {
    expect(labels(linksFor(as('GERENTE')))).toContain('Agente');
    expect(labels(linksFor(as('ATENCION')))).not.toContain('Agente');
    expect(labels(linksFor(as('DESPACHO')))).not.toContain('Agente');
  });

  it('sin sesión no hay enlaces con permiso', () => {
    expect(labels(linksFor(null))).toEqual(['Inicio', 'Despacho', 'Pedidos', 'Inventario', 'Categorías']);
  });
}

describe('splitNav', () => {
  fewCases();
  manyCases();
  simulatorCases();
  dispatchLinkCases();
  roleCases();
});
