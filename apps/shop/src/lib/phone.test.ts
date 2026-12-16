import { describe, expect, it } from 'vitest';
import { localBoPhone, toE164Bo } from './phone';

describe('toE164Bo', () => {
  it('SK Local number', () => {
    expect(toE164Bo('71-23-45-67')).toBe('+59171234567');
    expect(toE164Bo('7123 4567')).toBe('+59171234567');
  });

  it('SK Number with country code', () => {
    expect(toE164Bo('+591 71234567')).toBe('+59171234567');
    expect(toE164Bo('59171234567')).toBe('+59171234567');
    expect(toE164Bo('(+591) 6123-4567')).toBe('+59161234567');
  });

  it('SK Not a Bolivian mobile number', () => {
    for (const raw of ['12345', '', '51234567', '+5917123456', '+1 71234567', 'abc']) {
      expect(toE164Bo(raw)).toBeNull();
    }
  });
});

describe('localBoPhone', () => {
  it('un +591 móvil se muestra como 7123 4567', () => {
    expect(localBoPhone('+59171234567')).toBe('7123 4567');
  });

  it('otro país queda igual', () => {
    expect(localBoPhone('+5491112345678')).toBe('+5491112345678');
  });
});
