import { expect, it } from 'vitest';
import { chatLinkOf, customerName, customersQuery, lastOrderText, ordersCountText, ordersQuery } from './customers';

it('AC Open a customer — «2 pedidos», «1 pedido» y «Sin pedidos»', () => {
  expect(ordersCountText(2)).toBe('2 pedidos');
  expect(ordersCountText(1)).toBe('1 pedido');
  expect(ordersCountText(0)).toBe('Sin pedidos');
});

it('AC Open a customer — el nombre, o el WhatsApp agrupado si no tiene nombre', () => {
  expect(customerName({ name: 'José Pérez', phone: '+59171234567' })).toBe('José Pérez');
  expect(customerName({ name: null, phone: '+59171234567' })).toBe('+591 7123 4567');
});

it('AC Open a customer — la fecha del último pedido en la hora de La Paz, o nada', () => {
  expect(lastOrderText('2026-12-15T19:00:00Z')).toBe('Último pedido: 15/12, 15:00');
  expect(lastOrderText(null)).toBeNull();
});

it('AC Search by WhatsApp digits — los pedidos se piden por los dígitos del teléfono y el chat abre el caso', () => {
  expect(ordersQuery('+59171234567')).toBe('orders?q=59171234567&page=1');
  expect(chatLinkOf('c1')).toBe('/casos?caso=c1');
});

it('AC Search by name — la búsqueda manda el texto recortado y la página; sin texto, solo la página', () => {
  expect(customersQuery('  jose ', 2)).toBe('customers?page=2&q=jose');
  expect(customersQuery('   ', 1)).toBe('customers?page=1');
  expect(customersQuery('José Pérez', 1)).toBe('customers?page=1&q=Jos%C3%A9+P%C3%A9rez');
});
