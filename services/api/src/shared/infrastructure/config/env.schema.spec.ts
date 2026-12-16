import { envSchema } from './env.schema.js';

const KEY = 'k'.repeat(32);
const base = { DB_PASSWORD: 'secreto', AUTH_JWT_KEY: KEY };

const DEFAULTS = {
  NODE_ENV: 'development',
  PORT: 10010,
  DB_HOST: 'localhost',
  DB_PORT: 10001,
  DB_USER: 'clic_moda',
  DB_PASSWORD: 'secreto',
  DB_NAME: 'clic_moda',
  MEDIA_STORAGE: 'disk',
  S3_BUCKET: 'clic-moda-media',
  MEDIA_DISK_DIR: '.media',
  AUTH_JWT_KEY: KEY,
  AUTH_JWT_ISSUER: 'clic-moda-api',
  AUTH_JWT_AUDIENCE: 'clic-moda',
  AUTH_SCRYPT_LOG_N: 17,
  STOCK_QUEUE_WORKER: 'on',
  STOCK_QUEUE_POLL_MS: 200,
  EVENT_DISPATCHER: 'on',
  EVENT_DISPATCH_POLL_MS: 500,
  RESERVATION_TTL_SECONDS: 1800,
  RESERVATION_SWEEPER: 'on',
  RESERVATION_SWEEP_MS: 15000,
  ORDER_MAX_PAIRS_PER_CUSTOMER: 2,
  ORDER_SETTLE_WAIT_MS: 5000,
  ORDER_RESERVING_TIMEOUT_SECONDS: 120,
  CART_MAX_LINES: 10,
  CART_MAX_UNITS: 10,
  CART_TTL_SECONDS: 86400,
  CART_ISSUE_LIMIT: 20,
  CART_ISSUE_WINDOW_SECONDS: 600,
  WEB_ORDER_LIMIT: 20,
  WEB_ORDER_WINDOW_SECONDS: 600,
  WEB_HOLD_PAIRS_LIMIT: 200,
  TRUST_PROXY: 'loopback',
  SHOP_PUBLIC_URL: 'http://localhost:10012',
  CUSTOMER_LOGIN_LIMIT: 10,
  CUSTOMER_AUTH_LIMIT: 30,
  CUSTOMER_AUTH_WINDOW_SECONDS: 600,
  CHANNEL_ADAPTER: 'simulator',
  CONVERSATION_WORKER: 'on',
  CONVERSATION_POLL_MS: 250,
  CONVERSATION_LEASE_SECONDS: 60,
  CHANNEL_ATTACHMENT_MAX_BYTES: 5242880,
  COLLECTION_HOLD_MAX_SECONDS: 86400,
  ATTACHMENT_EXTENSION_SECONDS: 1800,
  AGENT_MODEL: 'off',
  DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
  DEEPSEEK_MODEL: 'deepseek-flash',
  DEEPSEEK_PRICE_INPUT_PER_M: 0.3,
  DEEPSEEK_PRICE_CACHED_PER_M: 0.006,
  DEEPSEEK_PRICE_OUTPUT_PER_M: 1.2,
  AGENT_MODEL_TIMEOUT_MS: 8000,
  AGENT_RESPONSE_BUDGET_MS: 20000,
  AGENT_MAX_TOOL_STEPS: 6,
  AGENT_DAILY_MESSAGES_PER_CHAT: 40,
  AGENT_MODEL_CALLS_PER_MINUTE: 30,
  AGENT_MONTHLY_BUDGET_USD: 10,
  AGENT_BUDGET_ALERT_PERCENT: 80,
  RETENTION_AGENT_LOG_DAYS: 90,
  RETENTION_NEVER_PAID_DAYS: 90,
  RETENTION_IDLE_ACCOUNT_DAYS: 365,
  RETENTION_PURGE: 'simulate',
  BACKUP_KEEP_DAYS: 14,
  ERASURE_LOG_PATH: '.erasures/cuentas-borradas.log',
};

describe('envSchema: valores por defecto y obligatorios', () => {
  it('aplica valores por defecto cuando solo hay contraseña de base de datos', () => {
    expect(envSchema.parse(base)).toEqual(DEFAULTS);
  });

  it('exige DB_PASSWORD', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
  });
});

describe('envSchema: conversión y rechazos', () => {
  it('convierte PORT y DB_PORT de texto a número', () => {
    const env = envSchema.parse({ ...base, PORT: '4100', DB_PORT: '5433' });
    expect([env.PORT, env.DB_PORT]).toEqual([4100, 5433]);
  });

  it('rechaza un NODE_ENV desconocido', () => {
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'staging' }).success).toBe(false);
  });

  it.each(['0', '70000', 'abc'])('rechaza el PORT inválido %s', (port) => {
    expect(envSchema.safeParse({ ...base, PORT: port }).success).toBe(false);
  });
});

describe('envSchema: autenticación', () => {
  it('exige AUTH_JWT_KEY', () => {
    expect(envSchema.safeParse({ DB_PASSWORD: 'secreto' }).success).toBe(false);
  });

  it('rechaza una AUTH_JWT_KEY demasiado corta', () => {
    expect(envSchema.safeParse({ DB_PASSWORD: 'secreto', AUTH_JWT_KEY: 'corta' }).success).toBe(
      false
    );
  });

  it.each(['9', '21', 'abc'])('rechaza un AUTH_SCRYPT_LOG_N fuera de rango (%s)', (logN) => {
    expect(envSchema.safeParse({ ...base, AUTH_SCRYPT_LOG_N: logN }).success).toBe(false);
  });
});

describe('envSchema: TRUST_PROXY', () => {
  it.each([
    ['no-es-una-direccion', false],
    [',', false],
    ['10.0.0.0/99', false],
    ['2', true],
    ['loopback,10.0.0.0/8', true],
  ])('TRUST_PROXY %s -> %s', (value, accepted) => {
    expect(envSchema.safeParse({ ...base, TRUST_PROXY: value }).success).toBe(accepted);
  });
});

describe('envSchema: reservas y pedidos', () => {
  const ok = (extra: Record<string, string>) => envSchema.safeParse({ ...base, ...extra }).success;

  it.each([
    ['30001', false],
    ['99', false],
    ['30000', true],
    ['100', true],
    ['150.5', false],
  ])('RESERVATION_SWEEP_MS %s -> %s', (value, accepted) => {
    expect(ok({ RESERVATION_SWEEP_MS: value })).toBe(accepted);
  });

  it.each([
    ['0', true],
    ['15001', false],
  ])('ORDER_SETTLE_WAIT_MS %s -> %s', (value, accepted) => {
    expect(ok({ ORDER_SETTLE_WAIT_MS: value })).toBe(accepted);
  });

  it.each([
    ['1800', false],
    ['1799', true],
  ])('ORDER_RESERVING_TIMEOUT_SECONDS %s con el TTL por defecto -> %s', (value, accepted) => {
    expect(ok({ ORDER_RESERVING_TIMEOUT_SECONDS: value })).toBe(accepted);
  });
});

const okWith = (extra: Record<string, string>) =>
  envSchema.safeParse({ ...base, ...extra }).success;
const google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto' };

function messageOf(env: Record<string, string>): string {
  const result = envSchema.safeParse(env);
  return result.success ? '' : result.error.issues.map((i) => i.message).join('|');
}

function accountDefaultCases(): void {
  // CA «Defaults»
  it('sin variables de cuentas deja Google apagado y los valores por defecto', () => {
    const env = envSchema.parse(base);

    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.GOOGLE_ISSUER).toBeUndefined();
    expect(env.SHOP_PUBLIC_URL).toBe('http://localhost:10012');
    expect([env.CUSTOMER_LOGIN_LIMIT, env.CUSTOMER_AUTH_LIMIT]).toEqual([10, 30]);
    expect(env.CUSTOMER_AUTH_WINDOW_SECONDS).toBe(600);
  });
}

function googleCredentialCases(): void {
  // CA «Only one Google credential»
  it.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'])('con solo %s no arranca', (key) => {
    const message = messageOf({ ...base, [key]: 'x' });

    expect(message).toContain('GOOGLE_CLIENT_ID');
    expect(message).toContain('GOOGLE_CLIENT_SECRET');
  });

  it('un valor vacío de una credencial cuenta como ausente', () => {
    expect(okWith({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' })).toBe(true);
    expect(okWith({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: '' })).toBe(false);
  });

  // CA «Empty issuer»
  it('con las dos credenciales y el emisor vacío arranca y el emisor queda ausente', () => {
    const env = envSchema.parse({ ...base, ...google, GOOGLE_ISSUER: '' });

    expect(env.GOOGLE_ISSUER).toBeUndefined();
  });
}

function accountLimitCases(): void {
  it.each(['tienda', 'x'])('rechaza SHOP_PUBLIC_URL y GOOGLE_ISSUER que no son URL (%s)', (v) => {
    expect(okWith({ SHOP_PUBLIC_URL: v })).toBe(false);
    expect(okWith({ ...google, GOOGLE_ISSUER: v })).toBe(false);
  });

  it.each([
    ['CUSTOMER_LOGIN_LIMIT', '1000'],
    ['CUSTOMER_AUTH_LIMIT', '1000'],
    ['CUSTOMER_AUTH_WINDOW_SECONDS', '86400'],
  ])('%s acepta su máximo %s y rechaza el siguiente', (key, max) => {
    expect(okWith({ [key]: max })).toBe(true);
    expect(okWith({ [key]: String(Number(max) + 1) })).toBe(false);
  });

  it.each(['CUSTOMER_LOGIN_LIMIT', 'CUSTOMER_AUTH_LIMIT', 'CUSTOMER_AUTH_WINDOW_SECONDS'])(
    '%s rechaza 0 y texto',
    (key) => {
      expect(okWith({ [key]: '0' })).toBe(false);
      expect(okWith({ [key]: 'diez' })).toBe(false);
    }
  );
}

describe('envSchema: cuentas de clientas', () => {
  accountDefaultCases();
  googleCredentialCases();
  accountLimitCases();
});

const prod = { ...base, NODE_ENV: 'production', SHOP_PUBLIC_URL: 'https://clicmoda.bo' };

function productionCases(): void {
  it('arranca con la tienda y sin emisor', () => {
    expect(envSchema.safeParse(prod).success).toBe(true);
  });

  // CA «Production without the shop URL»
  it('sin SHOP_PUBLIC_URL no arranca y nombra la variable', () => {
    const { SHOP_PUBLIC_URL: _omitted, ...without } = prod;

    expect(messageOf(without)).toContain('SHOP_PUBLIC_URL');
  });

  // CA «Production with another issuer»
  it('con otro emisor no arranca y nombra la variable', () => {
    const env = { ...prod, GOOGLE_ISSUER: 'http://127.0.0.1:9999' };

    expect(messageOf(env)).toContain('GOOGLE_ISSUER');
  });

  it('con el emisor de Google o vacío arranca', () => {
    const accepted = (issuer: string) => envSchema.safeParse({ ...prod, GOOGLE_ISSUER: issuer });

    expect(accepted('https://accounts.google.com').success).toBe(true);
    expect(accepted('').success).toBe(true);
  });
}

describe('envSchema: producción con cuentas', () => {
  productionCases();
});

function leaseCases(): void {
  it('CONVERSATION_LEASE_SECONDS acepta 15 y 600 y rechaza uno menos y uno más', () => {
    // Con un reclamo de 15 s el presupuesto del agente (20 s por defecto) debe bajar también.
    const budget = { AGENT_RESPONSE_BUDGET_MS: '2000' };
    expect(okWith({ ...budget, CONVERSATION_LEASE_SECONDS: '15' })).toBe(true);
    expect(okWith({ ...budget, CONVERSATION_LEASE_SECONDS: '600' })).toBe(true);
    expect(okWith({ ...budget, CONVERSATION_LEASE_SECONDS: '14' })).toBe(false);
    expect(okWith({ ...budget, CONVERSATION_LEASE_SECONDS: '601' })).toBe(false);
  });
}

describe('envSchema: duración del reclamo', leaseCases);

describe('envSchema: canal de chat', () => {
  it.each([
    ['CONVERSATION_POLL_MS', 20, 10000],
    ['CHANNEL_ATTACHMENT_MAX_BYTES', 10240, 10485760],
    ['COLLECTION_HOLD_MAX_SECONDS', 1800, 172800],
    ['ATTACHMENT_EXTENSION_SECONDS', 60, 7200],
  ])('%s acepta %i y %i y rechaza uno menos y uno más', (key, min, max) => {
    expect(okWith({ [key]: String(min) })).toBe(true);
    expect(okWith({ [key]: String(max) })).toBe(true);
    expect(okWith({ [key]: String(min - 1) })).toBe(false);
    expect(okWith({ [key]: String(max + 1) })).toBe(false);
  });

  it('rechaza un adaptador desconocido', () => {
    expect(okWith({ CHANNEL_ADAPTER: 'simulator' })).toBe(true);
    expect(okWith({ CHANNEL_ADAPTER: 'whatsapp' })).toBe(false);
  });

  it('CONVERSATION_WORKER solo admite on y off', () => {
    expect(okWith({ CONVERSATION_WORKER: 'off' })).toBe(true);
    expect(okWith({ CONVERSATION_WORKER: 'quizas' })).toBe(false);
  });
});

const RANGES: readonly [string, number, number][] = [
  ['AGENT_MODEL_TIMEOUT_MS', 1000, 30000],
  ['AGENT_RESPONSE_BUDGET_MS', 2000, 50000],
  ['AGENT_MAX_TOOL_STEPS', 1, 10],
  ['AGENT_DAILY_MESSAGES_PER_CHAT', 1, 500],
  ['AGENT_MODEL_CALLS_PER_MINUTE', 1, 600],
  ['AGENT_MONTHLY_BUDGET_USD', 0, 1000],
  ['AGENT_BUDGET_ALERT_PERCENT', 1, 99],
  ['RETENTION_AGENT_LOG_DAYS', 30, 365],
  ['DEEPSEEK_PRICE_INPUT_PER_M', 0, 100],
  ['DEEPSEEK_PRICE_CACHED_PER_M', 0, 100],
  ['DEEPSEEK_PRICE_OUTPUT_PER_M', 0, 100],
];

function agentRangeCases(): void {
  it.each(RANGES)('%s acepta %d y %d y rechaza uno menos y uno más', (key, min, max) => {
    expect(okWith({ [key]: String(min) })).toBe(true);
    expect(okWith({ [key]: String(max) })).toBe(true);
    expect(okWith({ [key]: String(min - 1) })).toBe(false);
    expect(okWith({ [key]: String(max + 1) })).toBe(false);
  });
}

function agentModelCasesPart1(): void {
  // SA «DeepSeek without a key»
  it('deepseek sin clave no arranca y el error nombra la clave', () => {
    expect(messageOf({ ...base, AGENT_MODEL: 'deepseek' })).toContain('DEEPSEEK_API_KEY');
    expect(messageOf({ ...base, AGENT_MODEL: 'deepseek', DEEPSEEK_API_KEY: '' })).toContain(
      'DEEPSEEK_API_KEY'
    );
    expect(okWith({ AGENT_MODEL: 'deepseek', DEEPSEEK_API_KEY: 'sk-prueba' })).toBe(true);
  });

  // SA «Scripted model in production»
  it('scripted en producción no arranca, y fuera de producción sí', () => {
    expect(okWith({ ...prod, AGENT_MODEL: 'scripted' })).toBe(false);
    expect(okWith({ AGENT_MODEL: 'scripted' })).toBe(true);
  });
}

function agentModelCasesPart2(): void {
  it('AGENT_MODEL vale off por defecto y AGENT_MODE queda sin valor', () => {
    const env = envSchema.parse(base);

    expect(env.AGENT_MODEL).toBe('off');
    expect(env.AGENT_MODE).toBeUndefined();
    expect(envSchema.parse({ ...base, AGENT_MODE: '' }).AGENT_MODE).toBeUndefined();
    expect(okWith({ AGENT_MODE: 'copilot' })).toBe(true);
    expect(okWith({ AGENT_MODE: 'otro' })).toBe(false);
  });

  it('el plazo de la respuesta debe ser menor que el del reclamo', () => {
    const equal = { CONVERSATION_LEASE_SECONDS: '15', AGENT_RESPONSE_BUDGET_MS: '15000' };

    expect(messageOf({ ...base, ...equal })).toContain('AGENT_RESPONSE_BUDGET_MS');
    expect(okWith({ ...equal, AGENT_RESPONSE_BUDGET_MS: '14999' })).toBe(true);
  });
}

function agentModelCasesPart3(): void {
  it('la dirección de DeepSeek es https, o 127.0.0.1 fuera de producción', () => {
    expect(okWith({ DEEPSEEK_BASE_URL: 'http://127.0.0.1:9999' })).toBe(true);
    expect(okWith({ DEEPSEEK_BASE_URL: 'http://ejemplo.com' })).toBe(false);
    expect(okWith({ ...prod, DEEPSEEK_BASE_URL: 'http://127.0.0.1:9999' })).toBe(false);
    expect(okWith({ ...prod, DEEPSEEK_BASE_URL: 'https://api.deepseek.com' })).toBe(true);
  });
}

function agentModelCases(): void {
  agentModelCasesPart1();
  agentModelCasesPart2();
  agentModelCasesPart3();
}

describe('envSchema: agente de ventas', () => {
  agentRangeCases();
  agentModelCases();
});

// El texto que ve quien arranca: el ZodError trae el nombre de la variable en la ruta de cada falla.
function startupText(env: Record<string, string>): string {
  const result = envSchema.safeParse(env);
  return result.success ? '' : result.error.message;
}

function retentionCases(): void {
  // DR «Term too short»
  it('RETENTION_NEVER_PAID_DAYS=7 no arranca y el texto nombra la variable', () => {
    expect(startupText({ ...base, RETENTION_NEVER_PAID_DAYS: '7' })).toContain(
      'RETENTION_NEVER_PAID_DAYS'
    );
  });

  it.each([
    ['RETENTION_IDLE_ACCOUNT_DAYS', '30'],
    ['BACKUP_KEEP_DAYS', '0'],
    ['RETENTION_PURGE', 'si'],
  ])('%s=%s se rechaza nombrando su variable', (key, value) => {
    expect(startupText({ ...base, [key]: value })).toContain(key);
  });

  it.each([
    ['RETENTION_NEVER_PAID_DAYS', '30', true],
    ['RETENTION_NEVER_PAID_DAYS', '3651', false],
    ['RETENTION_IDLE_ACCOUNT_DAYS', '90', true],
    ['BACKUP_KEEP_DAYS', '91', false],
    ['RETENTION_PURGE', 'on', true],
  ])('%s=%s -> %s', (key, value, accepted) => {
    expect(okWith({ [key]: value })).toBe(accepted);
  });
}

describe('envSchema: borrado por plazo', retentionCases);
