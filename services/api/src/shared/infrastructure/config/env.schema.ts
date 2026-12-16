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

// Un valor vacío cuenta como ausente (una variable sin valor en el `.env`).
const emptyAsUndefined = (value: unknown): unknown => (value === '' ? undefined : value);
const optionalText = z.preprocess(emptyAsUndefined, z.string().min(1).optional());
const optionalUrl = z.preprocess(emptyAsUndefined, z.url().optional());

const GOOGLE_ISSUER_DEFAULT = 'https://accounts.google.com';
const SHOP_PUBLIC_URL_DEV = 'http://localhost:10012';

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
  // Entrar con Google: las dos credenciales juntas o ninguna (sin ellas, Google queda apagado).
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  // Emisor de Google; solo las pruebas lo cambian. En producción, ausente o el de Google.
  GOOGLE_ISSUER: optionalUrl,
  // Dirección pública de la tienda (enlaces de contraseña y regreso de Google). En producción debe ser
  // la real: el valor por defecto (la tienda local) no se acepta.
  SHOP_PUBLIC_URL: z.preprocess(emptyAsUndefined, z.url().default(SHOP_PUBLIC_URL_DEV)),
  // Intentos de entrar con contraseña por correo en la ventana CUSTOMER_AUTH_WINDOW_SECONDS (1 a 1000).
  CUSTOMER_LOGIN_LIMIT: z.coerce.number().int().min(1).max(1000).default(10),
  // Registros y entradas de clientas por IP en la misma ventana (1 a 1000).
  CUSTOMER_AUTH_LIMIT: z.coerce.number().int().min(1).max(1000).default(30),
  // Ventana en segundos de los dos límites de cuentas (1 a 86400).
  CUSTOMER_AUTH_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(600),
  // Canal de chat: hoy solo el simulador del panel; el adaptador real suma un valor.
  CHANNEL_ADAPTER: z.enum(['simulator']).default('simulator'),
  // Trabajador de conversaciones: "off" lo apaga (otro proceso o pruebas); POLL_MS es la espera sin trabajo.
  CONVERSATION_WORKER: z.enum(['on', 'off']).default('on'),
  CONVERSATION_POLL_MS: z.coerce.number().int().min(20).max(10000).default(250),
  // Segundos de plazo de un mensaje reclamado o enviando antes de que otro lo retome o se dé por desconocido.
  CONVERSATION_LEASE_SECONDS: z.coerce.number().int().min(15).max(600).default(60),
  // Tamaño máximo en bytes de un adjunto de la clienta (10 KB a 10 MB).
  CHANNEL_ATTACHMENT_MAX_BYTES: z.coerce.number().int().min(10240).max(10485760).default(5242880),
  // Agente de ventas (D10): el modelo que responde. «off» deriva todo a una persona; «scripted» es solo para
  // pruebas y desarrollo; «deepseek» exige la clave.
  AGENT_MODEL: z.enum(['off', 'scripted', 'deepseek']).default('off'),
  // Sin valor: autónomo con el simulador y copiloto con cualquier otro canal (lo resuelve `agentModeOf`).
  AGENT_MODE: z.preprocess(emptyAsUndefined, z.enum(['autonomous', 'copilot']).optional()),
  DEEPSEEK_API_KEY: optionalText,
  DEEPSEEK_BASE_URL: z.preprocess(emptyAsUndefined, z.url().default('https://api.deepseek.com')),
  DEEPSEEK_MODEL: z.string().min(1).default('deepseek-flash'),
  // Dólares por millón de tokens; los valores por defecto son los de la hora pico (precios de DeepSeek
  // consultados el 2026-12-15 en https://api-docs.deepseek.com/quick_start/pricing/).
  DEEPSEEK_PRICE_INPUT_PER_M: z.coerce.number().min(0).max(100).default(0.3),
  DEEPSEEK_PRICE_CACHED_PER_M: z.coerce.number().min(0).max(100).default(0.006),
  DEEPSEEK_PRICE_OUTPUT_PER_M: z.coerce.number().min(0).max(100).default(1.2),
  // Milisegundos por llamada al modelo y para toda la respuesta de la clienta.
  AGENT_MODEL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),
  AGENT_RESPONSE_BUDGET_MS: z.coerce.number().int().min(2000).max(50000).default(20000),
  // Herramientas que una respuesta puede ejecutar como máximo.
  AGENT_MAX_TOOL_STEPS: z.coerce.number().int().min(1).max(10).default(6),
  // Respuestas del agente por chat y por día (America/La_Paz), y llamadas al modelo por minuto entre todos.
  AGENT_DAILY_MESSAGES_PER_CHAT: z.coerce.number().int().min(1).max(500).default(40),
  AGENT_MODEL_CALLS_PER_MINUTE: z.coerce.number().int().min(1).max(600).default(30),
  // Tope de gasto del mes en dólares y porcentaje en que se avisa.
  AGENT_MONTHLY_BUDGET_USD: z.coerce.number().min(0).max(1000).default(10),
  AGENT_BUDGET_ALERT_PERCENT: z.coerce.number().int().min(1).max(99).default(80),
  // Días que se guardan el cuerpo y la respuesta de cada llamada al modelo.
  RETENTION_AGENT_LOG_DAYS: z.coerce.number().int().min(30).max(365).default(90),
  // Tope en segundos de lo que una persona alarga la reserva al tomar un caso, desde la primera toma (30 min a 48 h).
  COLLECTION_HOLD_MAX_SECONDS: z.coerce.number().int().min(1800).max(172800).default(86400),
  // Segundos que suma un adjunto a la reserva, una sola vez por reserva (1 min a 2 h).
  ATTACHMENT_EXTENSION_SECONDS: z.coerce.number().int().min(60).max(7200).default(1800),
  // Días después de cerrarse que se borra un pedido que nunca se pagó, y la clienta que se queda sin pedidos.
  RETENTION_NEVER_PAID_DAYS: z.coerce.number().int().min(30).max(3650).default(90),
  // Días sin entrar tras los que se borra una cuenta de clienta sin pedidos en curso.
  RETENTION_IDLE_ACCOUNT_DAYS: z.coerce.number().int().min(90).max(3650).default(365),
  // Pasada diaria de borrado por plazo: off no corre, simulate solo cuenta, on borra de forma definitiva.
  RETENTION_PURGE: z.enum(['off', 'simulate', 'on']).default('simulate'),
  // Días que vive cada copia de seguridad (la usa deploy/backup.sh); la API la publica y poda con ella el registro de borrados.
  BACKUP_KEEP_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  // Archivo fuera de la base con la fecha y el id de cada cuenta borrada (se vuelve a aplicar tras restaurar).
  ERASURE_LOG_PATH: z.string().min(1).default('.erasures/cuentas-borradas.log'),
  // Proxies de confianza para leer la IP de la clienta: saltos, true/false o lista de direcciones.
  TRUST_PROXY: z.string().min(1).default('loopback').refine(isValidTrustProxy, {
    message: 'TRUST_PROXY debe ser un número de saltos, true, false o una lista de direcciones',
  }),
});

type Issue = (path: string, message: string) => void;

function checkGoogle(env: z.infer<typeof baseSchema>, issue: Issue): void {
  if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
    issue(
      env.GOOGLE_CLIENT_ID ? 'GOOGLE_CLIENT_SECRET' : 'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET deben venir juntas o ninguna'
    );
  }
}

function checkProduction(env: z.infer<typeof baseSchema>, issue: Issue): void {
  if (env.NODE_ENV !== 'production') return;
  if (env.SHOP_PUBLIC_URL === SHOP_PUBLIC_URL_DEV)
    issue('SHOP_PUBLIC_URL', 'SHOP_PUBLIC_URL es obligatoria en producción');
  if (env.GOOGLE_ISSUER && env.GOOGLE_ISSUER !== GOOGLE_ISSUER_DEFAULT) {
    issue(
      'GOOGLE_ISSUER',
      `GOOGLE_ISSUER en producción debe estar vacía o ser ${GOOGLE_ISSUER_DEFAULT}`
    );
  }
}

function checkAgent(env: z.infer<typeof baseSchema>, issue: Issue): void {
  if (env.AGENT_MODEL === 'deepseek' && !env.DEEPSEEK_API_KEY)
    issue('DEEPSEEK_API_KEY', 'DEEPSEEK_API_KEY es obligatoria con AGENT_MODEL=deepseek');
  if (env.AGENT_MODEL === 'scripted' && env.NODE_ENV === 'production')
    issue('AGENT_MODEL', 'AGENT_MODEL=scripted no se acepta en producción');
  if (env.AGENT_RESPONSE_BUDGET_MS >= env.CONVERSATION_LEASE_SECONDS * 1000) {
    issue(
      'AGENT_RESPONSE_BUDGET_MS',
      'AGENT_RESPONSE_BUDGET_MS debe ser menor que CONVERSATION_LEASE_SECONDS por 1000'
    );
  }
  const url = env.DEEPSEEK_BASE_URL;
  const local = url.startsWith('http://127.0.0.1') && env.NODE_ENV !== 'production';
  if (!url.startsWith('https://') && !local) {
    issue(
      'DEEPSEEK_BASE_URL',
      'DEEPSEEK_BASE_URL debe ser https (o http://127.0.0.1 fuera de producción)'
    );
  }
}

// Sin `.transform`: ConfigModule necesita ver las claves del objeto para no perder otras variables.
export const envSchema = baseSchema.superRefine((env, ctx) => {
  const issue: Issue = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (env.ORDER_RESERVING_TIMEOUT_SECONDS >= env.RESERVATION_TTL_SECONDS) {
    issue(
      'ORDER_RESERVING_TIMEOUT_SECONDS',
      'ORDER_RESERVING_TIMEOUT_SECONDS debe ser menor que RESERVATION_TTL_SECONDS'
    );
  }
  checkGoogle(env, issue);
  checkProduction(env, issue);
  checkAgent(env, issue);
});

export type Env = z.infer<typeof envSchema>;
