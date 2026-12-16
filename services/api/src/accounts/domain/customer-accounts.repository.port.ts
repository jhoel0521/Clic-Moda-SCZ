import type { CustomerAccount } from './entities/customer-account.entity.js';
import type { AccountEmail } from './value-objects/account-email.vo.js';
import type { AccountName } from './value-objects/account-name.vo.js';
import type { AccountPhone } from './value-objects/account-phone.vo.js';

export interface ProfileChanges {
  name?: AccountName;
  phone?: AccountPhone;
}

// Puerto de repositorio de cuentas: lo cumplen el fake y TypeOrmCustomerAccountsRepository.
export interface CustomerAccountsRepository {
  // Correo ocupado: EmailTakenError.
  create(input: { email: AccountEmail; passwordHash: string; now: Date }): Promise<CustomerAccount>;
  // Correo o identificador de Google ocupado: EmailTakenError. El correo nace verificado.
  createFromGoogle(input: {
    email: AccountEmail;
    name: AccountName | null;
    subject: string;
    now: Date;
  }): Promise<CustomerAccount>;
  findById(id: string): Promise<CustomerAccount | null>;
  findByEmail(email: AccountEmail): Promise<CustomerAccount | null>;
  findByGoogleSubject(subject: string): Promise<CustomerAccount | null>;
  // Suma el Google a la cuenta (conserva contraseña y número). Null si la cuenta no existe.
  attachGoogle(id: string, subject: string): Promise<CustomerAccount | null>;
  // Google gana (D4): en una transacción suma el Google, verifica el correo, quita contraseña,
  // WhatsApp y validación, y borra sus sesiones y sus enlaces sin usar.
  takeOverForGoogle(id: string, subject: string, now: Date): Promise<CustomerAccount | null>;
  // Si el número cambia quita la validación y borra los enlaces sin usar.
  updateProfile(id: string, changes: ProfileChanges, now: Date): Promise<CustomerAccount | null>;
  setPasswordHash(id: string, hash: string): Promise<void>;
  // Otra cuenta con el número validado: PhoneAlreadyValidatedError con su correo. Validar dos
  // veces la misma cuenta no falla. Null si no existe o no tiene número.
  validatePhone(id: string, input: { by: string; now: Date }): Promise<CustomerAccount | null>;
  // Cuentas cuyo correo o WhatsApp es igual a `q` (ya normalizado), hasta `limit`.
  search(q: string, limit: number): Promise<CustomerAccount[]>;
  countCreatedSince(from: Date): Promise<number>;
  // Devuelve si borró.
  delete(id: string): Promise<boolean>;
}

export const CUSTOMER_ACCOUNTS_REPOSITORY = Symbol('CustomerAccountsRepository');
