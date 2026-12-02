import type { INestApplication } from '@nestjs/common';
import {
  EVENT_DELIVERIES,
  type EventDeliveriesPort,
} from '../../src/shared/application/events/event-deliveries.port.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';

// `truncateAll` y `resetCatalog` vacían `event_subscribers`, y `EventOutbox.publish` solo crea entregas
// para las filas que existen: tras vaciar hay que volver a registrar a los suscriptores de la app.
export async function registerSubscribersAgain(app: INestApplication): Promise<void> {
  const deliveries = app.get<EventDeliveriesPort>(EVENT_DELIVERIES);
  await deliveries.registerSubscribers(app.get(EventSubscriberRegistry).names(), new Date());
}
