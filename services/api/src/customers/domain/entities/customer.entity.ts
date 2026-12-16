import type { CustomerName } from '../value-objects/customer-name.vo.js';
import type { PhoneNumber } from '../value-objects/phone-number.vo.js';

export interface CustomerProps {
  id: string;
  phone: PhoneNumber;
  name: CustomerName | null;
  createdAt: Date;
  updatedAt: Date;
}

// Entidad: se identifica por su id. Quien la registra no la modifica: el repositorio la devuelve ya viva.
export class Customer {
  private constructor(private readonly props: CustomerProps) {}

  static restore(props: CustomerProps): Customer {
    return new Customer({ ...props });
  }

  get id(): string {
    return this.props.id;
  }

  get phone(): PhoneNumber {
    return this.props.phone;
  }

  get name(): CustomerName | null {
    return this.props.name;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }
}
