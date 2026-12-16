import { describe, expect, it } from 'vitest';
import { clientIp } from './client-ip';

const fails = (): string => {
  throw new Error('sin socket');
};

describe('clientIp', () => {
  it('SK Invented IP: toma el último valor, el del proxy', () => {
    expect(clientIp('198.51.100.9, 203.0.113.7', () => '10.0.0.1')).toBe('203.0.113.7');
  });

  it('con un solo valor lo devuelve', () => {
    expect(clientIp('203.0.113.7', () => '10.0.0.1')).toBe('203.0.113.7');
  });

  it('ignora valores vacíos y recorta', () => {
    expect(clientIp(' 198.51.100.9 , 203.0.113.7 , ', () => '10.0.0.1')).toBe('203.0.113.7');
  });

  it('sin cabecera da lo que da el socket', () => {
    expect(clientIp(null, () => '127.0.0.1')).toBe('127.0.0.1');
    expect(clientIp('', () => '127.0.0.1')).toBe('127.0.0.1');
  });

  it('sin cabecera y con un socket que lanza o da vacío da null', () => {
    expect(clientIp(null, fails)).toBeNull();
    expect(clientIp(null, () => '')).toBeNull();
  });
});
