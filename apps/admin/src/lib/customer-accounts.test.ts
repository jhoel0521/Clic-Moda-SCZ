import { describe, expect, it } from 'vitest';
import { laPazTime, resetMessage, searchQuery, waLink } from './customer-accounts';

const url = 'https://tienda.test/cuenta/nueva-clave?t=abc';
const expiresAt = '2026-12-08T22:30:00Z';

describe('searchQuery', () => {
  it('con @ deja el correo recortado', () => {
    expect(searchQuery('  Ana@Correo.bo ')).toBe('Ana@Correo.bo');
  });

  it('ACA Search by WhatsApp — normaliza el número', () => {
    expect(searchQuery('7123 4567')).toBe('+59171234567');
  });

  it('un texto que no es correo ni WhatsApp da nulo', () => {
    expect(searchQuery('ana')).toBeNull();
    expect(searchQuery('   ')).toBeNull();
  });
});

describe('hora de Bolivia', () => {
  it('2026-12-08T22:30:00Z da 18:30', () => {
    expect(laPazTime(expiresAt)).toBe('18:30');
  });
});

describe('resetMessage y waLink', () => {
  it('ACA Send by WhatsApp — saludo con el nombre y la dirección sola en la última línea', () => {
    const message = resetMessage({ name: 'Ana', url, expiresAt });
    expect(message).toBe(`Hola Ana, con este enlace creas tu contraseña nueva. Vence a las 18:30.\n${url}`);
    expect(message.split('\n').at(-1)).toBe(url);
  });

  it('ACA Account without a name — empieza con «Hola, con este enlace»', () => {
    expect(resetMessage({ name: null, url, expiresAt })).toMatch(/^Hola, con este enlace/);
  });

  it('ACA Send by WhatsApp — abre wa.me al número sin signos con el mensaje codificado', () => {
    const message = resetMessage({ name: 'Ana', url, expiresAt });
    const link = new URL(waLink('+59171234567', message));
    expect(link.origin + link.pathname).toBe('https://wa.me/59171234567');
    expect(link.searchParams.get('text')).toBe(message);
  });
});
