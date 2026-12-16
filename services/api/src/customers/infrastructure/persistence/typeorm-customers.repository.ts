import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Customer } from '../../domain/entities/customer.entity.js';
import type { CustomersRepository } from '../../domain/customers.repository.port.js';
import { CustomerName } from '../../domain/value-objects/customer-name.vo.js';
import { PhoneNumber } from '../../domain/value-objects/phone-number.vo.js';

interface CustomerRow {
  id: string;
  phone: string;
  name: string | null;
  created_at: Date;
  updated_at: Date;
}

// Una sola escritura: la unicidad del teléfono resuelve los registros simultáneos (D10).
// `updated_at` solo cambia cuando se completa un nombre que faltaba; `seen_at` cambia en toda llamada (D2).
const REGISTER = `
  INSERT INTO customers (id, phone, name, created_at, updated_at, seen_at)
  VALUES ($1, $2, $3, $4, $4, $4)
  ON CONFLICT (phone) DO UPDATE SET
    seen_at = EXCLUDED.seen_at,
    name = COALESCE(customers.name, EXCLUDED.name),
    updated_at = CASE WHEN customers.name IS NULL AND EXCLUDED.name IS NOT NULL
      THEN EXCLUDED.updated_at ELSE customers.updated_at END
  RETURNING id, phone, name, created_at, updated_at`;

const FIND_BY_ID = `
  SELECT id, phone, name, created_at, updated_at FROM customers WHERE id = $1`;

const toDomain = (row: CustomerRow): Customer =>
  Customer.restore({
    id: row.id,
    phone: PhoneNumber.of(row.phone),
    name: row.name === null ? null : CustomerName.of(row.name),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

@Injectable()
export class TypeOrmCustomersRepository implements CustomersRepository {
  constructor(private readonly dataSource: DataSource) {}

  async register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer> {
    const params = [randomUUID(), phone.value, name?.value ?? null, new Date()];
    const rows: CustomerRow[] = await this.dataSource.query(REGISTER, params);
    return toDomain(rows[0]);
  }

  async findById(id: string): Promise<Customer | null> {
    const rows: CustomerRow[] = await this.dataSource.query(FIND_BY_ID, [id]);
    return rows.length ? toDomain(rows[0]) : null;
  }
}
