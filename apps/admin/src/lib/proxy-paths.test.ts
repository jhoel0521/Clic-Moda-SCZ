import { expect, it } from 'vitest';
import { allowed, isRawPath } from './proxy-paths';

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

const id = '3f8a1c52-9b7e-4d21-8c63-5a0e7d9b1f44';

it('ACA Other account routes are not forwarded — acepta las cuatro formas de customer-accounts', () => {
  for (const path of ['customer-accounts', `customer-accounts/${id}`]) expect(allowed(path), path).toBe(true);
  for (const tail of ['reset-links', 'whatsapp-validation']) {
    expect(allowed(`customer-accounts/${id}/${tail}`), tail).toBe(true);
  }
});

it('ACA Other account routes are not forwarded — rechaza el resto', () => {
  const rejected = ['customer-accounts/abc/reset-links', 'customer/me', 'customer-accounts/', 'customer-accounts-x'];
  rejected.push(`customer-accounts/${id}/otra`, `customer-accounts/${id}/reset-links/x`, 'customer/auth/login');
  for (const path of rejected) expect(allowed(path), path).toBe(false);
});

const chat = `conversations/${id}`;

it('SIM Proxy paths of chats — acepta cada ruta de D11', () => {
  const accepted = ['conversations', `${chat}/messages`, `${chat}/staff-messages`, `${chat}/return`, `${chat}/close`];
  accepted.push(`${chat}/attachments/${id}`, 'channel/agent-switch', 'channel/info', 'channel/simulator/inbound');
  for (const path of accepted) expect(allowed(path), path).toBe(true);
});

it('SIM Proxy paths of chats — rechaza las que solo se parecen', () => {
  const rejected = ['conversations-x', `${chat}/otra`, 'conversations/abc/messages', 'conversations/', `${chat}`];
  rejected.push('channel/simulator', 'channel/simulator/inbound/x', 'channel', `${chat}/attachments/abc`);
  for (const path of rejected) expect(allowed(path), path).toBe(false);
});

it('SIM Proxy paths of chats — isRawPath marca las dos rutas de bytes y las imágenes', () => {
  expect(isRawPath('channel/simulator/inbound')).toBe(true);
  expect(isRawPath(`${chat}/attachments/${id}`)).toBe(true);
  expect(isRawPath('media/abc')).toBe(true);
  for (const path of [`${chat}/messages`, 'channel/info', 'orders']) expect(isRawPath(path), path).toBe(false);
});

const draft = `${chat}/drafts/${id}`;

it('SA Status in the simulator — el proxy acepta agent/status y los textos del agente', () => {
  for (const path of ['agent/status', 'agent/texts', 'agent/texts/PAGOS', 'agent/texts/DIRECCION']) {
    expect(allowed(path), path).toBe(true);
  }
});

it('AT Edit from the screen — el proxy rechaza lo que solo se parece a los textos del agente', () => {
  const rejected = ['agent', 'agent/', 'agent/otra', 'agent/status/x', 'agent/texts/', 'agent/texts/pagos'];
  rejected.push('agent/texts/PAGOS/x', 'agent/texts/ABCDEFGHIJKLMNOPQ', 'agente/status', 'agent-x/status');
  for (const path of rejected) expect(allowed(path), path).toBe(false);
});

it('CB Proxy paths of the board — acepta casos, avisos, tomar, borradores y clientas', () => {
  const accepted = ['cases', 'cases/alerts', `cases/${id}`, `cases/${id}/take`, 'drafts', `${draft}/approve`];
  accepted.push(`${draft}/reject`, 'customers', `orders/${id}/collection-hold`);
  for (const path of accepted) expect(allowed(path), path).toBe(true);
});

it('CB Proxy paths of the board — rechaza sin uuid, con otra acción o con un nombre parecido', () => {
  const rejected = [
    'cases/',
    'cases/abc',
    'cases/abc/take',
    `cases/${id}/otra`,
    `cases/${id}/take/x`,
    'cases/alerts/x',
  ];
  rejected.push('cases-x', 'drafts/', 'drafts/x', 'conversations/abc/drafts/abc/approve', `${draft}/otra`);
  rejected.push(`${chat}/drafts/${id}`, `${chat}/drafts/abc/approve`, 'customers/', 'customers/x', 'customers-x');
  for (const path of rejected) expect(allowed(path), path).toBe(false);
});
