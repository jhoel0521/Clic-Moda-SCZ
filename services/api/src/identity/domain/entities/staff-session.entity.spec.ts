import { UserId } from '../value-objects/user-id.vo.js';
import {
  RENEW_AFTER_MS,
  renewalDue,
  STAFF_SESSION_IDLE_MS,
  StaffSession,
} from './staff-session.entity.js';

const OPENED = new Date('2026-12-01T10:00:00.000Z');
const MINUTE = 60 * 1000;
const after = (ms: number): Date => new Date(OPENED.getTime() + ms);

const session = (): StaffSession =>
  StaffSession.open({ id: 'abc', keyHash: 'hash', userId: UserId.generate(), now: OPENED });

describe('StaffSession: plazo sin uso', () => {
  it('los plazos son 90 días y 1 hora', () => {
    expect([STAFF_SESSION_IDLE_MS, RENEW_AFTER_MS]).toEqual([7_776_000_000, 3_600_000]);
  });

  it('al abrirla, creación y último uso son la misma hora', () => {
    expect([session().createdAt, session().lastUsedAt]).toEqual([OPENED, OPENED]);
  });

  it('vence a los 90 días del último uso', () => {
    expect(session().expiresAt().getTime()).toBe(OPENED.getTime() + STAFF_SESSION_IDLE_MS);
  });

  it('justo antes de los 90 días sigue viva', () => {
    expect(session().isExpiredAt(after(STAFF_SESSION_IDLE_MS - 1))).toBe(false);
  });

  it('justo en los 90 días ya venció', () => {
    expect(session().isExpiredAt(after(STAFF_SESSION_IDLE_MS))).toBe(true);
  });
});

describe('renewalDue: renovar pasada una hora', () => {
  it('a los 59 minutos todavía no toca', () => {
    expect(renewalDue(OPENED, after(59 * MINUTE))).toBe(false);
  });

  it('a los 60 minutos ya toca', () => {
    expect(renewalDue(OPENED, after(60 * MINUTE))).toBe(true);
  });
});
