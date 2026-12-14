import { z } from 'zod';
import { parseTrustProxy } from '../http/configure-http.js';

function isValidTrustProxy(raw: string): boolean {
  try {
    parseTrustProxy(raw);
    return true;
  } catch {
    return false;
  }
}

const port = z.coerce.number().int().min(1).max(65535);

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: port.default(10010),
  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: port.default(10001),
  DB_USER: z.string().min(1).default('clic_moda'),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1).default('clic_moda'),
  // Almacenamiento de imágenes: "s3" (SeaweedFS, aislado) o "disk" (respaldo local). Las claves de S3
  // solo se exigen con "s3" (lo valida readMediaConfig al construir el módulo de medios).
  MEDIA_STORAGE: z.enum(['s3', 'disk']).default('disk'),
  S3_ENDPOINT: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(3).default('clic-moda-media'),
  S3_ACCESS_KEY: z.string().min(1).optional(),
  S3_SECRET_KEY: z.string().min(1).optional(),
  MEDIA_DISK_DIR: z.string().min(1).default('.media'),
  // Clave con la que se firman los tokens de acceso. Obligatoria y sin valor por defecto.
  AUTH_JWT_KEY: z.string().min(32, 'AUTH_JWT_KEY debe tener al menos 32 caracteres'),
  AUTH_JWT_ISSUER: z.string().min(1).default('clic-moda-api'),
  AUTH_JWT_AUDIENCE: z.string().min(1).default('clic-moda'),
  // Costo de scrypt (2^N). 17 es el valor recomendado; las pruebas lo bajan para ir más rápido.
  AUTH_SCRYPT_LOG_N: z.coerce.number().int().min(10).max(20).default(17),
  // Procesador de la cola de stock: "off" lo desactiva (otro proceso o pruebas) y POLL_MS es la espera sin trabajo.
  STOCK_QUEUE_WORKER: z.enum(['on', 'off']).default('on'),
  STOCK_QUEUE_POLL_MS: z.coerce.number().int().min(20).max(10000).default(200),
  // Despachador de eventos: "off" lo apaga (los eventos quedan guardados y se entregan al encenderlo).
  EVENT_DISPATCHER: z.enum(['on', 'off']).default('on'),
  EVENT_DISPATCH_POLL_MS: z.coerce.number().int().min(20).max(10000).default(500),
  // Segundos que una reserva vive sin confirmarse; debe ser mayor que ORDER_RESERVING_TIMEOUT_SECONDS.
  RESERVATION_TTL_SECONDS: z.coerce.number().int().min(6).max(86400).default(1800),
  // Segundos que se retiene una reserva mientras se confirma el pedido.
  RESERVATION_CONFIRM_HOLD_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  // Barrido de reservas vencidas y conciliación de pedidos: "off" los apaga.
  RESERVATION_SWEEPER: z.enum(['on', 'off']).default('on'),
  // Espera en milisegundos entre barridos de reservas vencidas.
  RESERVATION_SWEEP_MS: z.coerce.number().int().min(100).max(30000).default(15000),
  // Pares máximos que una clienta puede tener apartados a la vez.
  ORDER_MAX_PAIRS_PER_CUSTOMER: z.coerce.number().int().min(1).max(20).default(2),
  // Milisegundos que crear y confirmar un pedido esperan al resultado antes de responder 202.
  ORDER_SETTLE_WAIT_MS: z.coerce.number().int().min(0).max(15000).default(5000),
  // Segundos que un pedido puede estar en RESERVING antes de vencer; menor que RESERVATION_TTL_SECONDS.
  ORDER_RESERVING_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(3600).default(120),
  // Líneas máximas por carrito.
  CART_MAX_LINES: z.coerce.number().int().min(1).max(50).default(10),
  // Unidades máximas por carrito.
  CART_MAX_UNITS: z.coerce.number().int().min(1).max(50).default(10),
  // Segundos de vida de un carrito.
  CART_TTL_SECONDS: z.coerce.number().int().min(60).max(604800).default(86400),
  // Códigos de carrito que una IP puede pedir en la ventana CART_ISSUE_WINDOW_SECONDS.
  CART_ISSUE_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
  // Ventana en segundos del límite de códigos de carrito.
  CART_ISSUE_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(600),
  // Pedidos web que una IP puede enviar en la ventana WEB_ORDER_WINDOW_SECONDS.
  WEB_ORDER_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
  // Ventana en segundos del límite de pedidos web por IP.
  WEB_ORDER_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(600),
  // Pares apartados sin pago a la vez por pedidos web, entre todas las clientas.
  WEB_HOLD_PAIRS_LIMIT: z.coerce.number().int().min(1).max(10000).default(200),
  // Proxies de confianza para leer la IP de la clienta: saltos, true/false o lista de direcciones.
  TRUST_PROXY: z.string().min(1).default('loopback').refine(isValidTrustProxy, {
    message: 'TRUST_PROXY debe ser un número de saltos, true, false o una lista de direcciones',
  }),
});

export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.ORDER_RESERVING_TIMEOUT_SECONDS >= env.RESERVATION_TTL_SECONDS) {
    ctx.addIssue({
      code: 'custom',
      path: ['ORDER_RESERVING_TIMEOUT_SECONDS'],
      message: 'ORDER_RESERVING_TIMEOUT_SECONDS debe ser menor que RESERVATION_TTL_SECONDS',
    });
  }
});

export type Env = z.infer<typeof envSchema>;
