import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEST_DB_NAME = 'clic_moda_test';

// Las e2e SIEMPRE usan la base de pruebas, nunca la de desarrollo. Las variables ya definidas
// (p. ej. en CI) tienen prioridad sobre .env, salvo DB_NAME y NODE_ENV, que se fuerzan.
export function useTestDatabase(): void {
  if (existsSync('.env')) process.loadEnvFile('.env');
  process.env.DB_NAME = TEST_DB_NAME;
  process.env.NODE_ENV = 'test';
  // Solo para pruebas: clave fija no secreta y scrypt barato (las e2e hashean contraseñas).
  process.env.AUTH_JWT_KEY ??= 'clave-solo-para-pruebas-e2e-0123456789abcdef';
  process.env.AUTH_SCRYPT_LOG_N = '10';
  // Las pruebas invocan el procesamiento de la cola de forma determinista, no con el temporizador.
  process.env.STOCK_QUEUE_WORKER = 'off';
  // Igual con el despachador de eventos: las pruebas lo invocan a mano (dispatchOnce).
  process.env.EVENT_DISPATCHER = 'off';
  // El barrido de reservas y la conciliación de pedidos comparten interruptor: las pruebas los invocan a mano.
  process.env.RESERVATION_SWEEPER = 'off';
  // El trabajador de conversaciones tampoco corre solo: las pruebas lo avanzan con drainConversations.
  process.env.CONVERSATION_WORKER = 'off';
  // El agente de ventas no llama a ningún modelo salvo que la prueba lo pida: un .env con deepseek no se cuela.
  process.env.AGENT_MODEL = 'off';
  process.env.AGENT_MODE = '';
  // Crear y confirmar un pedido no esperan a que se asiente: la prueba avanza el trabajo con drainAll.
  process.env.ORDER_SETTLE_WAIT_MS = '0';
  // Las pruebas corren la pasada de borrado por plazo a mano; el registro de cuentas borradas va a una carpeta temporal.
  process.env.RETENTION_PURGE = 'off';
  process.env.ERASURE_LOG_PATH = join(
    mkdtempSync(join(tmpdir(), 'erasures-')),
    'cuentas-borradas.log'
  );
  // Las e2e de la API guardan imágenes en disco; el contrato de S3 usa SeaweedFS con su propio bucket.
  process.env.MEDIA_STORAGE = 'disk';
  process.env.MEDIA_DISK_DIR = '.media-test';
}
