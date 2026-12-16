import { BUSINESS_TEXT_KEYS, type BusinessTextKey } from '../domain/agent-values.js';
import { DEFAULT_BUSINESS_TEXTS } from '../domain/default-business-texts.js';
import type { AgentText, AgentTextsRepository } from '../domain/agent-texts.repository.port.js';

export class InMemoryAgentTexts implements AgentTextsRepository {
  private readonly saved = new Map<BusinessTextKey, AgentText>();

  async all(): Promise<AgentText[]> {
    return BUSINESS_TEXT_KEYS.map(
      (key) =>
        this.saved.get(key) ?? {
          ...{ key, body: DEFAULT_BUSINESS_TEXTS[key], isDefault: true, updatedAt: null },
        }
    );
  }

  async remove(key: BusinessTextKey): Promise<AgentText> {
    this.saved.delete(key);
    return { key, body: DEFAULT_BUSINESS_TEXTS[key], isDefault: true, updatedAt: null };
  }

  async save(
    key: BusinessTextKey,
    body: string,
    _by: string | null,
    now: Date
  ): Promise<AgentText> {
    const text: AgentText = { key, body, isDefault: false, updatedAt: now };
    this.saved.set(key, text);
    return text;
  }
}
