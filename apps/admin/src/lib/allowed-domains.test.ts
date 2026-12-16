import { describe, expect, it } from 'vitest';
import { allowedDomainsFrom } from './allowed-domains';

describe('allowedDomainsFrom', () => {
  it('una URL válida da su dominio con https', () => {
    expect(allowedDomainsFrom('https://tienda.example.bo')).toEqual([
      { protocol: 'https', hostname: 'tienda.example.bo' },
    ]);
  });

  it('ignora la ruta y el puerto', () => {
    expect(allowedDomainsFrom('https://tienda.example.bo:8443/x')).toEqual([
      { protocol: 'https', hostname: 'tienda.example.bo' },
    ]);
  });

  it('vacío o ausente da una lista vacía, sin localhost', () => {
    expect(allowedDomainsFrom('')).toEqual([]);
    expect(allowedDomainsFrom(undefined)).toEqual([]);
  });

  it('una URL inválida lanza', () => {
    expect(() => allowedDomainsFrom('no es url')).toThrow('SITE_URL no es una URL válida');
  });
});
