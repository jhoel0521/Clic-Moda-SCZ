import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AgentText, AgentTextsRepository } from '../../domain/agent-texts.repository.port.js';
import { BUSINESS_TEXT_KEYS, type BusinessTextKey } from '../../domain/agent-values.js';
import { DEFAULT_BUSINESS_TEXTS } from '../../domain/default-business-texts.js';

interface TextRow {
  key: BusinessTextKey;
  body: string;
  updated_at: Date;
}

const UPSERT = `
  INSERT INTO agent_texts (key, body, updated_at, updated_by) VALUES ($1, $2, $3, $4)
  ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = EXCLUDED.updated_at,
    updated_by = EXCLUDED.updated_by`;

const saved = (row: TextRow): AgentText => ({
  ...{ key: row.key, body: row.body, isDefault: false, updatedAt: row.updated_at },
});

// Los seis textos del negocio (D8): lo guardado, y el genérico del código donde nadie guardó nada.
@Injectable()
export class TypeOrmAgentTexts implements AgentTextsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async all(): Promise<AgentText[]> {
    const rows: TextRow[] = await this.dataSource.query(
      `SELECT key, body, updated_at FROM agent_texts`
    );
    const byKey = new Map(rows.map((row) => [row.key, saved(row)]));
    return BUSINESS_TEXT_KEYS.map(
      (key) =>
        byKey.get(key) ?? {
          ...{ key, body: DEFAULT_BUSINESS_TEXTS[key], isDefault: true, updatedAt: null },
        }
    );
  }

  async remove(key: BusinessTextKey): Promise<AgentText> {
    await this.dataSource.query('DELETE FROM agent_texts WHERE key = $1', [key]);
    return { key, body: DEFAULT_BUSINESS_TEXTS[key], isDefault: true, updatedAt: null };
  }

  async save(key: BusinessTextKey, body: string, by: string | null, now: Date): Promise<AgentText> {
    await this.dataSource.query(UPSERT, [key, body, now, by]);
    return { key, body, isDefault: false, updatedAt: now };
  }
}
