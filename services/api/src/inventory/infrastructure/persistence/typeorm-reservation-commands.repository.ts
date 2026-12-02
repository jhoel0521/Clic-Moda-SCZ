import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type { ReservationCommandsRepository } from '../../domain/reservation-commands.repository.port.js';
import { NS_ENQUEUE } from '../../../shared/infrastructure/database/advisory-locks.js';

const INSERT = `
  INSERT INTO stock_commands
    (id, variant_id, type, quantity, reason, operator, idempotency_key, request_hash,
     status, attempts, available_at, accepted_at, type_code, reservation_id, holder_ref, line_no)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', 0, $9, $9, $10, $11, $12, $13)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id`;

// Encola los comandos de reserva de una entrega en una sola transacción (D2 «Encolado»).
@Injectable()
export class TypeOrmReservationCommandsRepository implements ReservationCommandsRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Una clave que ya existe (de reserva o de movimiento) no crea nada ni se compara su huella: la
  // clave deriva del id de la reserva, así que una clave repetida siempre pide lo mismo.
  enqueueAll(commands: ReservationCommand[]): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      await this.lockLanes(manager, commands);
      let created = 0;
      for (const command of commands) {
        if (await this.insertCommand(manager, command)) created += 1;
      }
      return created;
    });
  }

  // Un candado por variante, en orden de id para no bloquearse con otro encolado: `seq` sigue el
  // orden de confirmación, igual que en `StockCommandsRepository.enqueue`.
  private async lockLanes(manager: EntityManager, commands: ReservationCommand[]): Promise<void> {
    const lanes = [...new Set(commands.map((command) => command.variantId.value))].sort();
    for (const lane of lanes) {
      await manager.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [NS_ENQUEUE, lane]);
    }
  }

  private async insertCommand(
    manager: EntityManager,
    command: ReservationCommand
  ): Promise<boolean> {
    const inserted: { id: string }[] = await manager.query(INSERT, [
      command.id.value,
      command.variantId.value,
      command.type,
      command.units.units,
      command.reason.value,
      command.operator.value,
      command.idempotencyKey.value,
      command.requestHash,
      command.acceptedAt,
      command.typeCode?.value ?? null,
      command.reservationId.value,
      command.holderRef?.value ?? null,
      command.lineNo,
    ]);
    return inserted.length > 0;
  }
}
