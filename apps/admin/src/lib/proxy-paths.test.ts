import { expect, it } from 'vitest';
import { allowed } from './proxy-paths';

it('rutas del proxy — acepta pedidos, catálogo, imágenes y configuración', () => {
  for (const path of ['orders', 'orders/abc/confirm-payment', 'catalog/products', 'media', 'store-settings']) {
    expect(allowed(path), path).toBe(true);
  }
});

it('rutas del proxy — rechaza las que solo se parecen a pedidos', () => {
  for (const path of ['orders-x', 'public/orders', 'pedidos']) {
    expect(allowed(path), path).toBe(false);
  }
});
