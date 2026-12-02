import { InvalidCustomerNameError, InvalidPhoneNumberError } from '../errors/customer.errors.js';
import { CustomerName } from './customer-name.vo.js';
import { PhoneNumber } from './phone-number.vo.js';

describe('PhoneNumber', () => {
  it('rechaza el formato local, sin prefijo de país', () => {
    expect(() => PhoneNumber.of('70000001')).toThrow(InvalidPhoneNumberError);
  });

  it('quita espacios y guiones', () => {
    expect(PhoneNumber.of('+591 700-00001').value).toBe('+59170000001');
  });

  it.each(['+0123456789', '+5917', '+1234567890123456', 'abc'])('rechaza "%s"', (raw) => {
    expect(() => PhoneNumber.of(raw)).toThrow(InvalidPhoneNumberError);
  });

  it('dos teléfonos con el mismo número son iguales por valor', () => {
    expect(PhoneNumber.of('+591 70000001').equals(PhoneNumber.of('+59170000001'))).toBe(true);
  });
});

describe('CustomerName', () => {
  it('rechaza 81 caracteres y acepta 80', () => {
    expect(() => CustomerName.of('x'.repeat(81))).toThrow(InvalidCustomerNameError);
    expect(CustomerName.of('x'.repeat(80)).value).toHaveLength(80);
  });

  it('se recorta', () => {
    expect(CustomerName.of('  Ana  ').value).toBe('Ana');
  });

  it('rechaza un nombre de solo espacios', () => {
    expect(() => CustomerName.of('   ')).toThrow(InvalidCustomerNameError);
  });
});
