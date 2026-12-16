import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EnqueueReservationCommandUseCase } from '../../src/inventory/application/use-cases/enqueue-reservation-command.use-case.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import {
  ExtendReservationsForAttachmentUseCase,
  HoldReservationsForCollectionUseCase,
  ReleaseCollectionHoldUseCase,
} from '../../src/inventory/application/use-cases/collection-hold.use-cases.js';
import { ReservationCommand } from '../../src/inventory/domain/entities/reservation-command.entity.js';
import { RESERVATION_COMMANDS_REPOSITORY } from '../../src/inventory/domain/reservation-commands.repository.port.js';
import { STOCK_RESERVATIONS_REPOSITORY } from '../../src/inventory/domain/stock-reservations.repository.port.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { resetCatalog, startApp } from '../support/http.js';
import { drainAll, stockedVariant } from '../support/work.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const HOLDER = 'pedido-cobro';
const clock = new FakeClock(new Date('2026-12-15T10:00:00Z'));
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);
const sweep = async (): Promise<void> => {
  await app.get(SweepDueReservationsUseCase).execute();
  await drainAll(app);
};

// Una reserva ACTIVE de un par, hecha por la cola con la hora del reloj de la prueba.
async function reserve(holder = HOLDER): Promise<{ id: string; variantId: string }> {
  await resetCatalog(app);
  return reserveAnother(holder);
}

async function reserveAnother(holder: string): Promise<{ id: string; variantId: string }> {
  const variantId = await stockedVariant(app, 1);
  const id = ReservationId.generate().value;
  const command = { type: 'RESERVE', reservationId: id, holderRef: holder, lineNo: 1 } as const;
  await app
    .get(EnqueueReservationCommandUseCase)
    .execute({ commands: [{ ...command, variantId, units: 1 }] });
  await drainAll(app);
  return { id, variantId };
}

const statusOf = async (id: string): Promise<string> =>
  (await db().query('SELECT status FROM stock_reservations WHERE id = $1', [id]))[0].status;

const reservedOf = async (variantId: string): Promise<number> =>
  (await db().query('SELECT reserved FROM stock_levels WHERE variant_id = $1', [variantId]))[0]
    .reserved;

const holdNow = () => app.get(HoldReservationsForCollectionUseCase).execute({ holderRef: HOLDER });
const releaseNow = () => app.get(ReleaseCollectionHoldUseCase).execute({ holderRef: HOLDER });
const attachNow = () =>
  app.get(ExtendReservationsForAttachmentUseCase).execute({ holderRef: HOLDER });

describe('«en cobro» con la cola y el barrido', () => {
  // CH «Queue keeps the new time»
  it('un EXPIRE ya encolado para el vencimiento viejo termina NOT_DUE y la reserva sigue ACTIVE', async () => {
    const { id, variantId } = await reserve();
    const [{ expires_at: dueAt }] = await db().query(
      'SELECT expires_at FROM stock_reservations WHERE id = $1',
      [id]
    );
    const target = { reservationId: ReservationId.of(id), variantId: VariantId.of(variantId) };
    const expire = ReservationCommand.expire(
      { ...target, units: 1, dueAt, generation: 0 },
      clock.now()
    );
    await app.get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll([expire]);
    await holdNow();

    clock.advance(31 * MINUTE);
    await sweep();

    expect([await statusOf(id), await reservedOf(variantId)]).toEqual(['ACTIVE', 1]);
    const [command] = await db().query(
      `SELECT status, reject_reason FROM stock_commands WHERE type = 'EXPIRE' AND reservation_id = $1`,
      [id]
    );
    expect(command).toEqual({ status: 'REJECTED', reject_reason: 'NOT_DUE' });
  });
});

describe('«en cobro» con el plazo que se vence', () => {
  it('una reserva tomada y soltada vence a los 30 minutos de soltarla y el par vuelve a estar disponible', async () => {
    const { id, variantId } = await reserve();
    await holdNow();
    clock.advance(2 * HOUR);
    await releaseNow();

    clock.advance(29 * MINUTE);
    await sweep();
    expect(await statusOf(id)).toBe('ACTIVE');
    clock.advance(2 * MINUTE);
    await sweep();

    expect([await statusOf(id), await reservedOf(variantId)]).toEqual(['EXPIRED', 0]);
  });

  it('una tomada vence al llegar al tope de 24 horas', async () => {
    const { id, variantId } = await reserve();
    await holdNow();

    clock.advance(23 * HOUR + 59 * MINUTE);
    await sweep();
    expect(await statusOf(id)).toBe('ACTIVE');
    clock.advance(2 * MINUTE);
    await sweep();

    expect([await statusOf(id), await reservedOf(variantId)]).toEqual(['EXPIRED', 0]);
  });
});

describe('«en cobro» con un adjunto', () => {
  it('una alargada por un adjunto vence a los 30 minutos extra, y el segundo adjunto no suma', async () => {
    const { id } = await reserve();
    await attachNow();
    clock.advance(10 * MINUTE);
    await attachNow();

    clock.advance(49 * MINUTE);
    await sweep();
    expect(await statusOf(id)).toBe('ACTIVE');
    clock.advance(2 * MINUTE);
    await sweep();

    expect(await statusOf(id)).toBe('EXPIRED');
  });
});

// Una vuelta de la carrera: tomar a las 29:59 contra el barrido que corre pasados los 30 minutos.
async function raceRound(round: number): Promise<void> {
  const holder = `pedido-carrera-${String(round)}`;
  const { id, variantId } = await reserveAnother(holder);
  const created = clock.now();
  const early = new Date(created.getTime() + 30 * MINUTE - 1000);
  clock.advance(30 * MINUTE + 1000);
  const repository = app.get(STOCK_RESERVATIONS_REPOSITORY);

  const [changed] = await Promise.all([
    repository.holdForCollection(holder, early, 86_400),
    sweep(),
  ]);
  await sweep();

  const status = await statusOf(id);
  expect(status).toBe(changed === 1 ? 'ACTIVE' : 'EXPIRED');
  expect(await reservedOf(variantId)).toBe(changed === 1 ? 1 : 0);
}

describe('«en cobro» contra el barrido que vence reservas', () => {
  it('en 20 vueltas, una reserva que vence no revive y una que se alarga no vence', async () => {
    await resetCatalog(app);
    for (let round = 0; round < 20; round++) await raceRound(round);
  }, 120_000);
});
