import type { AccountEmail } from '../value-objects/account-email.vo.js';
import type { AccountName } from '../value-objects/account-name.vo.js';
import type { AccountPhone } from '../value-objects/account-phone.vo.js';

export interface CustomerAccountProps {
  id: string;
  email: AccountEmail;
  emailVerifiedAt: Date | null;
  name: AccountName | null;
  phone: AccountPhone | null;
  phoneValidatedAt: Date | null;
  phoneValidatedBy: string | null;
  passwordHash: string | null;
  googleSubject: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// La cuenta de una clienta. Se identifica por su id; el repositorio la devuelve ya viva.
export class CustomerAccount {
  private constructor(private readonly props: CustomerAccountProps) {}

  static restore(props: CustomerAccountProps): CustomerAccount {
    return new CustomerAccount({ ...props });
  }

  get id(): string {
    return this.props.id;
  }
  get email(): AccountEmail {
    return this.props.email;
  }
  get emailVerifiedAt(): Date | null {
    return this.props.emailVerifiedAt;
  }
  get name(): AccountName | null {
    return this.props.name;
  }
  get phone(): AccountPhone | null {
    return this.props.phone;
  }
  get phoneValidatedAt(): Date | null {
    return this.props.phoneValidatedAt;
  }
  get phoneValidatedBy(): string | null {
    return this.props.phoneValidatedBy;
  }
  get passwordHash(): string | null {
    return this.props.passwordHash;
  }
  get googleSubject(): string | null {
    return this.props.googleSubject;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  // Perfil completo: nombre y WhatsApp.
  get profileComplete(): boolean {
    return this.props.name !== null && this.props.phone !== null;
  }
  get hasPassword(): boolean {
    return this.props.passwordHash !== null;
  }
  get hasGoogle(): boolean {
    return this.props.googleSubject !== null;
  }
  get emailVerified(): boolean {
    return this.props.emailVerifiedAt !== null;
  }
  get phoneValidated(): boolean {
    return this.props.phoneValidatedAt !== null;
  }

  // Copia con cambios: la entidad no se muta.
  with(changes: Partial<CustomerAccountProps>): CustomerAccount {
    return new CustomerAccount({ ...this.props, ...changes });
  }
}
