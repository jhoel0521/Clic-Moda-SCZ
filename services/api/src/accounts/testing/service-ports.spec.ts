import { PasswordHasher } from '@nestjs/authentication';
import { PackageCustomerPasswordHasher } from '../infrastructure/external/package-customer-password-hasher.js';
import { RandomResetTokens } from '../infrastructure/external/random-reset-tokens.js';
import { FakePasswordHasher } from './fake-password-hasher.js';
import { FakeResetTokens } from './fake-reset-tokens.js';
import { passwordHasherContract } from './password-hasher.contract.js';
import { resetTokensContract } from './reset-tokens.contract.js';

passwordHasherContract('fake', () => new FakePasswordHasher());
passwordHasherContract(
  'adaptador del paquete',
  () => new PackageCustomerPasswordHasher(new PasswordHasher({ logN: 10 }))
);
resetTokensContract('fake', () => new FakeResetTokens());
resetTokensContract('adaptador aleatorio', () => new RandomResetTokens());

describe('RandomResetTokens', () => {
  it('el token tiene 43 caracteres base64url y el hash 64 hexadecimales', () => {
    const { token, hash } = new RandomResetTokens().generate();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
