import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { envSchema } from '../src/shared/infrastructure/config/env.schema.js';

// forRoot valida las variables en el momento de llamarlo, por eso se invoca dentro de cada prueba.
const compileConfig = () =>
  Test.createTestingModule({
    imports: [ConfigModule.forRoot({ validationSchema: envSchema, ignoreEnvFile: true })],
  }).compile();

const KEYS = [
  'NODE_ENV',
  'PORT',
  'DB_PASSWORD',
  'AUTH_JWT_KEY',
  'RESERVATION_TTL_SECONDS',
  'RESERVATION_CONFIRM_HOLD_SECONDS',
  'RESERVATION_SWEEPER',
  'RESERVATION_SWEEP_MS',
  'ORDER_MAX_PAIRS_PER_CUSTOMER',
  'ORDER_SETTLE_WAIT_MS',
  'ORDER_RESERVING_TIMEOUT_SECONDS',
  'CART_MAX_LINES',
  'CART_MAX_UNITS',
  'CART_TTL_SECONDS',
  'CART_ISSUE_LIMIT',
  'CART_ISSUE_WINDOW_SECONDS',
  'WEB_ORDER_LIMIT',
  'WEB_ORDER_WINDOW_SECONDS',
  'WEB_HOLD_PAIRS_LIMIT',
  'TRUST_PROXY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_ISSUER',
  'SHOP_PUBLIC_URL',
  'CUSTOMER_LOGIN_LIMIT',
  'CUSTOMER_AUTH_LIMIT',
  'CUSTOMER_AUTH_WINDOW_SECONDS',
  'CHANNEL_ADAPTER',
  'CONVERSATION_WORKER',
  'CONVERSATION_POLL_MS',
  'CONVERSATION_LEASE_SECONDS',
  'CHANNEL_ATTACHMENT_MAX_BYTES',
  'COLLECTION_HOLD_MAX_SECONDS',
  'ATTACHMENT_EXTENSION_SECONDS',
  'AGENT_MODEL',
  'AGENT_MODE',
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_MODEL',
  'DEEPSEEK_PRICE_INPUT_PER_M',
  'DEEPSEEK_PRICE_CACHED_PER_M',
  'DEEPSEEK_PRICE_OUTPUT_PER_M',
  'AGENT_MODEL_TIMEOUT_MS',
  'AGENT_RESPONSE_BUDGET_MS',
  'AGENT_MAX_TOOL_STEPS',
  'AGENT_DAILY_MESSAGES_PER_CHAT',
  'AGENT_MODEL_CALLS_PER_MINUTE',
  'AGENT_MONTHLY_BUDGET_USD',
  'AGENT_BUDGET_ALERT_PERCENT',
  'RETENTION_AGENT_LOG_DAYS',
  'RETENTION_NEVER_PAID_DAYS',
  'RETENTION_IDLE_ACCOUNT_DAYS',
  'RETENTION_PURGE',
  'BACKUP_KEEP_DAYS',
  'ERASURE_LOG_PATH',
] as const;

// Guarda las variables que toca la prueba y devuelve la función que las restaura.
function snapshotEnv(): () => void {
  const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
  return () => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
}

// Cada prueba parte de un entorno válido y lo deja como estaba.
function useValidEnv(): void {
  let restoreEnv: () => void;

  beforeEach(() => {
    restoreEnv = snapshotEnv();
    process.env.DB_PASSWORD = 'secreto';
    process.env.AUTH_JWT_KEY = 'k'.repeat(32);
  });

  afterEach(() => restoreEnv());
}

describe('Configuración (e2e): valores', () => {
  useValidEnv();

  it('lee un PORT válido ya convertido a número', async () => {
    process.env.PORT = '4100';
    const moduleRef = await compileConfig();

    expect(moduleRef.get(ConfigService).get('PORT')).toBe(4100);
  });

  it('no arranca si PORT no es un puerto válido', async () => {
    process.env.PORT = 'abc';

    await expect(compileConfig()).rejects.toThrow();
  });
});

describe('Configuración (e2e): variables obligatorias', () => {
  useValidEnv();

  it('no arranca si falta DB_PASSWORD', async () => {
    delete process.env.DB_PASSWORD;

    await expect(compileConfig()).rejects.toThrow();
  });

  it('no arranca si falta AUTH_JWT_KEY', async () => {
    delete process.env.AUTH_JWT_KEY;

    await expect(compileConfig()).rejects.toThrow();
  });
});

// Cada caso fija variables y espera que el arranque falle nombrando las variables indicadas.
type Case = [name: string, env: Record<string, string>, mentions: string[]];

const each = (key: string, values: string[], extra: Record<string, string> = {}): Case[] =>
  values.map((v): Case => [`${key}=${v}`, { [key]: v, ...extra }, [key]]);

const reservationCases: Case[] = [
  ...each('RESERVATION_TTL_SECONDS', ['5', '86401', 'treinta'], {
    ORDER_RESERVING_TIMEOUT_SECONDS: '5',
  }),
  ...each('RESERVATION_SWEEP_MS', ['99', '30001']),
  ...each('RESERVATION_SWEEPER', ['maybe']),
  [
    'TTL no mayor que el plazo de RESERVING',
    { RESERVATION_TTL_SECONDS: '100' },
    ['RESERVATION_TTL_SECONDS', 'ORDER_RESERVING_TIMEOUT_SECONDS'],
  ],
];

const orderCases: Case[] = [
  ...each('ORDER_MAX_PAIRS_PER_CUSTOMER', ['0', '21', 'dos']),
  ...each('ORDER_SETTLE_WAIT_MS', ['-1', '15001']),
  ...each('ORDER_RESERVING_TIMEOUT_SECONDS', ['4', '3601']),
  [
    'plazo 120 con TTL 120',
    { ORDER_RESERVING_TIMEOUT_SECONDS: '120', RESERVATION_TTL_SECONDS: '120' },
    ['ORDER_RESERVING_TIMEOUT_SECONDS', 'RESERVATION_TTL_SECONDS'],
  ],
];

const cartCases: Case[] = [
  ...each('CART_MAX_LINES', ['0', '51', 'diez']),
  ...each('CART_MAX_UNITS', ['0', '51']),
  ...each('CART_TTL_SECONDS', ['59', '604801']),
  ...each('CART_ISSUE_LIMIT', ['0', '1001']),
  ...each('CART_ISSUE_WINDOW_SECONDS', ['0', '86401']),
];

const webOrderCases: Case[] = [
  ...each('WEB_ORDER_LIMIT', ['0', '1001', 'seis']),
  ...each('WEB_ORDER_WINDOW_SECONDS', ['0', '86401']),
  ...each('WEB_HOLD_PAIRS_LIMIT', ['0', '10001']),
];

const proxyCases: Case[] = each('TRUST_PROXY', ['no-es-una-direccion', ',', '10.0.0.0/99']);

const accountCases: Case[] = [
  ...each('CUSTOMER_LOGIN_LIMIT', ['0', '1001', 'diez']),
  ...each('CUSTOMER_AUTH_LIMIT', ['0', '1001', 'diez']),
  ...each('CUSTOMER_AUTH_WINDOW_SECONDS', ['0', '86401', 'diez']),
  ...each('SHOP_PUBLIC_URL', ['tienda']),
  ...each('GOOGLE_ISSUER', ['x'], { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto' }),
  [
    'una sola credencial de Google',
    { GOOGLE_CLIENT_ID: 'id' },
    ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  ],
  ['producción sin la dirección de la tienda', { NODE_ENV: 'production' }, ['SHOP_PUBLIC_URL']],
  [
    'producción con otro emisor',
    {
      NODE_ENV: 'production',
      SHOP_PUBLIC_URL: 'https://clicmoda.bo',
      GOOGLE_ISSUER: 'http://127.0.0.1:9999',
    },
    ['GOOGLE_ISSUER'],
  ],
];

const channelCases: Case[] = [
  ...each('CHANNEL_ADAPTER', ['whatsapp']),
  ...each('CONVERSATION_WORKER', ['quizas']),
  ...each('CONVERSATION_POLL_MS', ['19', '10001']),
  ...each('CONVERSATION_LEASE_SECONDS', ['14', '601']),
  ...each('CHANNEL_ATTACHMENT_MAX_BYTES', ['10239', '10485761']),
  ...each('COLLECTION_HOLD_MAX_SECONDS', ['1799', '172801']),
  ...each('ATTACHMENT_EXTENSION_SECONDS', ['59', '7201']),
];

const agentCases: Case[] = [
  ...each('AGENT_MODEL', ['gpt']),
  ...each('AGENT_MODE', ['solo']),
  ...each('AGENT_MODEL_TIMEOUT_MS', ['999', '30001']),
  ...each('AGENT_RESPONSE_BUDGET_MS', ['1999', '50001']),
  ...each('AGENT_MAX_TOOL_STEPS', ['0', '11']),
  ...each('AGENT_DAILY_MESSAGES_PER_CHAT', ['0', '501']),
  ...each('AGENT_MODEL_CALLS_PER_MINUTE', ['0', '601']),
  ...each('AGENT_MONTHLY_BUDGET_USD', ['-1', '1001']),
  ...each('AGENT_BUDGET_ALERT_PERCENT', ['0', '100']),
  ...each('RETENTION_AGENT_LOG_DAYS', ['29', '366']),
  ...each('DEEPSEEK_PRICE_INPUT_PER_M', ['-1', '101']),
  ['deepseek sin clave', { AGENT_MODEL: 'deepseek' }, ['DEEPSEEK_API_KEY']],
  [
    'scripted en producción',
    { NODE_ENV: 'production', SHOP_PUBLIC_URL: 'https://clicmoda.bo', AGENT_MODEL: 'scripted' },
    ['AGENT_MODEL'],
  ],
  [
    'el plazo de respuesta igual al reclamo',
    { CONVERSATION_LEASE_SECONDS: '15', AGENT_RESPONSE_BUDGET_MS: '15000' },
    ['AGENT_RESPONSE_BUDGET_MS'],
  ],
];

const everyCase: Case[] = [
  ...reservationCases,
  ...orderCases,
  ...cartCases,
  ...webOrderCases,
  ...proxyCases,
  ...accountCases,
  ...channelCases,
  ...agentCases,
];

describe('Configuración (e2e): reservas, pedidos, carritos y cuentas', () => {
  useValidEnv();

  it.each(everyCase)('no arranca con %s', async (_name, env, mentions) => {
    Object.assign(process.env, env);
    const error = await compileConfig().then(
      () => undefined,
      (e: Error) => e
    );

    expect(error).toBeDefined();
    for (const name of mentions) expect(error?.message).toContain(name);
  });

  it('arranca con los valores más cortos de las pruebas de la puerta', async () => {
    process.env.RESERVATION_TTL_SECONDS = '6';
    process.env.ORDER_RESERVING_TIMEOUT_SECONDS = '5';

    await expect(compileConfig()).resolves.toBeDefined();
  });

  // SR «The old hold setting is ignored»
  it('ignora RESERVATION_CONFIRM_HOLD_SECONDS, aunque su valor sea inválido', async () => {
    process.env.RESERVATION_CONFIRM_HOLD_SECONDS = '59';
    await expect(compileConfig()).resolves.toBeDefined();

    const parsed = envSchema.parse(process.env);
    expect(Object.keys(parsed)).not.toContain('RESERVATION_CONFIRM_HOLD_SECONDS');
  });
});
