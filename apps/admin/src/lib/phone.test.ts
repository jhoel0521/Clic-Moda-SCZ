import { describe, expect, it } from 'vitest';
import { formatPhone, toE164Bo } from './phone';

describe('toE164Bo', () => {
  it('número local', () => {
    expect(toE164Bo('71-23-45-67')).toBe('+59171234567');
    expect(toE164Bo('7123 4567')).toBe('+59171234567');
  });

  it('número con prefijo del país', () => {
    expect(toE164Bo('+591 71234567')).toBe('+59171234567');
    expect(toE164Bo('59171234567')).toBe('+59171234567');
    expect(toE164Bo('(+591) 6123-4567')).toBe('+59161234567');
  });

  it('no es un celular boliviano', () => {
    for (const raw of ['12345', '', '51234567', '+5917123456', '+1 71234567', 'abc']) {
      expect(toE164Bo(raw)).toBeNull();
    }
  });
});

describe('formatPhone', () => {
  it('agrupa un WhatsApp boliviano en E.164', () => {
    expect(formatPhone('+59171234567')).toBe('+591 7123 4567');
    expect(formatPhone('+59161234567')).toBe('+591 6123 4567');
  });

  it('deja tal cual lo que no es un celular boliviano en E.164', () => {
    for (const raw of ['71234567', '+5917123456', '+1 71234567', '', 'abc']) expect(formatPhone(raw)).toBe(raw);
  });
});
