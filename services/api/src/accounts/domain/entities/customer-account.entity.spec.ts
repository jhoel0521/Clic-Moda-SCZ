import { AccountEmail } from '../value-objects/account-email.vo.js';
import { AccountName } from '../value-objects/account-name.vo.js';
import { AccountPhone } from '../value-objects/account-phone.vo.js';
import { CustomerAccount } from './customer-account.entity.js';

const NOW = new Date('2026-12-01T10:00:00Z');

const bare = (): CustomerAccount =>
  CustomerAccount.restore({
    id: 'a',
    email: AccountEmail.of('ana@correo.bo'),
    emailVerifiedAt: null,
    name: null,
    phone: null,
    phoneValidatedAt: null,
    phoneValidatedBy: null,
    passwordHash: null,
    googleSubject: null,
    createdAt: NOW,
    updatedAt: NOW,
  });

describe('CustomerAccount', () => {
  it('sin nombre ni número el perfil no está completo', () => {
    expect(bare().profileComplete).toBe(false);
  });

  it('con solo el nombre o solo el número no está completo', () => {
    const name = AccountName.of('Ana');
    const phone = AccountPhone.of('+59171234567');

    expect(bare().with({ name }).profileComplete).toBe(false);
    expect(bare().with({ phone }).profileComplete).toBe(false);
    expect(bare().with({ name, phone }).profileComplete).toBe(true);
  });

  it('refleja contraseña, Google y correo verificado', () => {
    const account = bare().with({ passwordHash: 'h', googleSubject: 's', emailVerifiedAt: NOW });

    expect([account.hasPassword, account.hasGoogle, account.emailVerified]).toEqual([
      true,
      true,
      true,
    ]);
    expect([bare().hasPassword, bare().hasGoogle, bare().emailVerified]).toEqual([
      false,
      false,
      false,
    ]);
  });
});
