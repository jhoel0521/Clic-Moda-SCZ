import type { CustomerAccount } from '../../domain/entities/customer-account.entity.js';

// Lo que ve la clienta de su cuenta: nunca el hash ni las sesiones.
export interface AccountResult {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly phone: string | null;
  readonly phoneValidated: boolean;
  readonly hasPassword: boolean;
  readonly hasGoogle: boolean;
  readonly profileComplete: boolean;
}

// Lo que ve el equipo: suma cuándo se validó el WhatsApp y cuándo se creó la cuenta.
export interface StaffAccountResult extends AccountResult {
  readonly phoneValidatedAt: Date | null;
  readonly createdAt: Date;
}

export const toAccountResult = (account: CustomerAccount): AccountResult => ({
  id: account.id,
  email: account.email.value,
  name: account.name?.value ?? null,
  phone: account.phone?.value ?? null,
  phoneValidated: account.phoneValidated,
  hasPassword: account.hasPassword,
  hasGoogle: account.hasGoogle,
  profileComplete: account.profileComplete,
});

export const toStaffAccountResult = (account: CustomerAccount): StaffAccountResult => ({
  ...toAccountResult(account),
  phoneValidatedAt: account.phoneValidatedAt,
  createdAt: account.createdAt,
});

export interface SignUpCustomerCommand {
  readonly email: string;
  readonly password: string;
}

export interface SignInCustomerCommand {
  readonly email: string;
  readonly password: string;
}

export interface UpdateProfileCommand {
  readonly accountId: string;
  // `undefined` no toca el campo; un texto vacío sí se valida.
  readonly name?: string;
  readonly phone?: string;
}

export interface ChangePasswordCommand {
  readonly accountId: string;
  readonly currentPassword: string;
  readonly newPassword: string;
}

export interface CreateResetLinkCommand {
  readonly accountId: string;
  // Quién del personal lo crea (queda en `created_by`).
  readonly createdBy: string;
}

export interface ResetLinkResult {
  readonly url: string;
  readonly expiresAt: Date;
  readonly email: string;
  readonly name: string | null;
  readonly phone: string;
}

export interface UseResetLinkCommand {
  readonly token: string;
  readonly password: string;
}

export interface SavedCartResult {
  readonly lines: readonly {
    readonly slug: string;
    readonly sku: string;
    readonly units: number;
  }[];
}

export interface ReplaceSavedCartCommand {
  readonly accountId: string;
  readonly lines: readonly {
    readonly slug: string;
    readonly sku: string;
    readonly units: number;
  }[];
}

export interface SearchAccountsResult {
  readonly items: readonly StaffAccountResult[];
  readonly newAccounts: { readonly today: number; readonly last7Days: number };
}

export interface ValidateWhatsAppCommand {
  readonly accountId: string;
  // Quién del personal valida.
  readonly by: string;
}

export interface ValidateWhatsAppResult {
  readonly account: StaffAccountResult;
  readonly linkedOrders: number;
}
