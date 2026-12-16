import { parseTrustProxy } from './configure-http.js';

describe('parseTrustProxy', () => {
  it.each([' , ', 'loopback, nada', '10.0.0.0/99', ',', 'no-es-una-direccion', '::1/129'])(
    'lanza con %j',
    (raw) => {
      expect(() => parseTrustProxy(raw)).toThrow();
    }
  );

  it.each([
    ['2', 2],
    ['true', true],
    ['false', false],
    ['loopback', ['loopback']],
    ['127.0.0.1,10.0.0.5', ['127.0.0.1', '10.0.0.5']],
    ['10.0.0.1, 10.0.0.0/8', ['10.0.0.1', '10.0.0.0/8']],
    ['::1, fe80::/10', ['::1', 'fe80::/10']],
  ])('interpreta %j', (raw, expected) => {
    expect(parseTrustProxy(raw)).toEqual(expected);
  });
});
