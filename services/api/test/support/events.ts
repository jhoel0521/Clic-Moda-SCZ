import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CLOCK, type ClockPort } from '../../src/inventory/application/ports/inventory.ports.js';
import {
  EVENT_DELIVERIES,
  type EventDeliveriesPort,
} from '../../src/shared/application/events/event-deliveries.port.js';
import type { EventSubscriber } from '../../src/shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';

// `truncateAll` y `resetCatalog` vacían `event_subscribers`, y `EventOutbox.publish` solo crea entregas
// para las filas que existen: tras vaciar hay que volver a registrar a los suscriptores de la app.
export async function registerSubscribersAgain(app: INestApplication): Promise<void> {
  const deliveries = app.get<EventDeliveriesPort>(EVENT_DELIVERIES);
  await deliveries.registerSubscribers(app.get(EventSubscriberRegistry).names(), new Date());
}

// Suscriptor que lanza siempre y cuenta sus llamadas. Reemplaza a uno real con `overrides` y se registra en
// `beforeInit`; su entrega llega a «necesita revisión» tras 5 intentos.
export function failingSubscriber(name: string): EventSubscriber & { calls: number } {
  const subscriber = {
    name,
    calls: 0,
    handle: async (): Promise<void> => {
      subscriber.calls += 1;
      throw new Error(`falla de prueba de ${name}`);
    },
  };
  return subscriber;
}

// Corre `available_at` de las entregas pendientes del suscriptor `ms` milisegundos hacia adelante.
export async function delayDeliveries(
  app: INestApplication,
  subscriber: string,
  ms: number
): Promise<void> {
  await app.get(DataSource).query(
    `UPDATE event_deliveries SET available_at = available_at + ($2 || ' milliseconds')::interval
     WHERE subscriber = $1 AND status = 'pending'`,
    [subscriber, String(ms)]
  );
}

// Fija `available_at` de las entregas pendientes del suscriptor en `at`.
export async function releaseDeliveries(
  app: INestApplication,
  subscriber: string,
  at: Date
): Promise<void> {
  await app
    .get(DataSource)
    .query(
      "UPDATE event_deliveries SET available_at = $2 WHERE subscriber = $1 AND status = 'pending'",
      [subscriber, at]
    );
}

async function pendingOf(app: INestApplication, subscriber: string): Promise<number> {
  const sql = `SELECT count(*)::int AS n FROM event_deliveries
               WHERE subscriber = $1 AND status = 'pending'`;
  const rows = await app.get(DataSource).query(sql, [subscriber]);
  return rows[0].n;
}

// Entrega hasta agotar las entregas pendientes del suscriptor, adelantando 1 h el reloj en cada vuelta
// para saltar la espera de los reintentos. Requiere que el suscriptor falle (si no, termina al entregar).
export async function exhaustDeliveries(app: INestApplication, subscriber: string): Promise<void> {
  const start = app.get<ClockPort>(CLOCK).now().getTime();
  for (let round = 1; (await pendingOf(app, subscriber)) > 0; round++) {
    if (round > 1000) throw new Error('exhaustDeliveries no terminó');
    await app.get(EventDispatcher).dispatchOnce(new Date(start + round * 3_600_000));
  }
}
