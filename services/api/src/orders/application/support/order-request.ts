import { createHash } from 'node:crypto';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import { InvalidRefError } from '../../domain/errors/order.errors.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { REQUEST_MODES } from '../../domain/value-objects/order-values.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import type { PlaceOrderCommand } from '../dtos/order.dtos.js';

export interface OrderRequestLimits {
  cartMaxLines: number;
  cartMaxUnits: number;
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,64}$/;

const issue = (field: string, message: string): FieldIssue => ({ field, message });

function keyIssues(command: PlaceOrderCommand): FieldIssue[] {
  const key = command.idempotencyKey;
  if (key === null || !IDEMPOTENCY_KEY.test(key)) {
    return [issue('idempotencyKey', 'La clave de idempotencia debe tener de 8 a 64 caracteres')];
  }
  return [];
}

// Uno y solo uno de `cartCode` y `lines`.
function sourceIssues(command: PlaceOrderCommand): FieldIssue[] {
  if ((command.cartCode === null) !== (command.lines === null)) return [];
  return [issue('cartCode', 'Manda el código del carrito o las líneas, uno de los dos')];
}

// Una sola falla por el campo `lines`: vacía, con demasiadas líneas o con demasiadas unidades.
function sizeIssues(lines: NonNullable<PlaceOrderCommand['lines']>, limits: OrderRequestLimits) {
  const units = lines.reduce((total, line) => total + (line.units > 0 ? line.units : 0), 0);
  if (lines.length === 0) return [issue('lines', 'El pedido necesita al menos una línea')];
  if (lines.length > limits.cartMaxLines) {
    return [issue('lines', `El pedido admite como máximo ${limits.cartMaxLines} líneas`)];
  }
  if (units > limits.cartMaxUnits) {
    return [issue('lines', `El pedido admite como máximo ${limits.cartMaxUnits} unidades`)];
  }
  return [];
}

// Las unidades de cada línea y las variantes repetidas (la segunda aparición).
function lineIssues(lines: NonNullable<PlaceOrderCommand['lines']>): FieldIssue[] {
  const seen = new Set<string>();
  return lines.flatMap((line, index) => {
    const found: FieldIssue[] = [];
    if (!Number.isInteger(line.units) || line.units < 1) {
      found.push(issue(`lines[${index}].units`, 'Las unidades deben ser un entero de 1 o más'));
    }
    if (seen.has(line.variantId)) {
      found.push(issue(`lines[${index}].variantId`, 'La variante está repetida'));
    }
    seen.add(line.variantId);
    return found;
  });
}

function linesIssues(command: PlaceOrderCommand, limits: OrderRequestLimits): FieldIssue[] {
  if (command.lines === null) return [];
  return [...sizeIssues(command.lines, limits), ...lineIssues(command.lines)];
}

// `TERMINAL` no se pide al crear: la pone el equipo en un pedido que ya existe (D1).
function deliveryIssues(command: PlaceOrderCommand): FieldIssue[] {
  if ((REQUEST_MODES as readonly string[]).includes(command.deliveryMode)) return [];
  return [issue('deliveryMode', 'La modalidad debe ser DELIVERY o PICKUP')];
}

function refIssues(command: PlaceOrderCommand): FieldIssue[] {
  if (command.ref === null) return [];
  try {
    Ref.of(command.ref);
    return [];
  } catch (error) {
    if (!(error instanceof InvalidRefError)) throw error;
    return [issue('ref', error.message)];
  }
}

// Paso 1 de `PlaceOrder` (D8): lo que no necesita leer nada. Junta los errores y lanza un
// `FieldValidationError` (422) con los campos de D11; no valida la clienta, que se valida al registrarla.
export function validatePlaceOrder(command: PlaceOrderCommand, limits: OrderRequestLimits): void {
  const issues = [
    ...keyIssues(command),
    ...sourceIssues(command),
    ...linesIssues(command, limits),
    ...deliveryIssues(command),
    ...refIssues(command),
  ];
  if (issues.length > 0) throw new FieldValidationError(issues);
}

// El código tal como lo normaliza la lectura; uno mal formado queda como llegó.
function normalizedCode(raw: string): string {
  try {
    return CartCode.parse(raw).value;
  } catch {
    return raw;
  }
}

// Orden por unidades de código, igual en cualquier configuración regional.
const byVariant = (a: { variantId: string }, b: { variantId: string }): number =>
  Number(a.variantId > b.variantId) - Number(a.variantId < b.variantId);

// Huella del contenido de un pedido (D8): origen, teléfono sin espacios ni guiones, código o líneas
// ordenadas por variante, modalidad, `ref` y nombre de quien recibe. El mismo contenido en otro orden
// da la misma huella.
export function requestHashOf(command: PlaceOrderCommand): string {
  const lines = [...(command.lines ?? [])]
    .map(({ variantId, units }) => ({ variantId, units }))
    .sort(byVariant);
  const content = {
    ...{ source: command.source, phone: command.customer.phone.replace(/[\s-]/g, '') },
    ...{ cartCode: command.cartCode === null ? null : normalizedCode(command.cartCode) },
    ...{ lines: command.lines === null ? null : lines },
    ...{ deliveryMode: command.deliveryMode, ref: command.ref },
    recipientName: command.recipientName,
  };
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
