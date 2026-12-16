import { ValidationError } from '../../../shared/domain/errors/domain.error.js';

export class InvalidPhoneNumberError extends ValidationError {
  constructor() {
    super('El teléfono debe ir en formato internacional, por ejemplo +59170000001');
  }
}

export class InvalidCustomerNameError extends ValidationError {
  constructor() {
    super('El nombre debe tener entre 1 y 80 caracteres');
  }
}
