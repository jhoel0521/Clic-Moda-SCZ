// La clienta tal como la ve el pedido: su contacto, para las rutas del personal (D7).
export interface DirectoryCustomer {
  id: string;
  phone: string;
  name: string | null;
}

// Lo que el pedido necesita del registro de clientas (D10). Lo implementa `CustomersDirectoryAdapter`
// sobre los casos de uso que `CustomersModule` exporta: `orders` no importa código de `customers`.
export interface CustomerDirectoryPort {
  // Registra a la clienta por su teléfono o la encuentra, y devuelve su id. Un teléfono o un nombre
  // inválido sale como `FieldValidationError` en `customer.phone` o `customer.name`.
  register(phone: string, name: string | null): Promise<string>;
  find(id: string): Promise<DirectoryCustomer | null>;
}

export const CUSTOMER_DIRECTORY = Symbol('CustomerDirectoryPort');
