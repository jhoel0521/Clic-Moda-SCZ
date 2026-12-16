import { randomUUID } from 'node:crypto';
import type { ConversationHistoryPort } from '../application/ports/conversation-history.port.js';
import type { SeedMessage } from './fake-conversation-history.js';

// El contrato siembra con lo que cada adaptador sabe hacer (el fake, en memoria; Postgres, con SQL).
export interface HistoryHarness {
  readonly history: ConversationHistoryPort;
  seed(contact: { phone: string; name: string | null }, messages: SeedMessage[]): Promise<string>;
}
export type HistoryFactory = () => Promise<HistoryHarness>;

const CONTACT = { phone: '+59170000003', name: 'Carla Quispe' };
const said = (author: SeedMessage['author'], text: string | null, extra = {}): SeedMessage => ({
  author,
  text,
  ...extra,
});

function readCases(make: HistoryFactory): void {
  it('devuelve los mensajes en orden y el contacto aparte', async () => {
    const { history, seed } = await make();
    const id = await seed(CONTACT, [
      said('CUSTOMER', 'hola'),
      said('AGENT', 'buenas'),
      said('STAFF', 'ya voy'),
    ]);

    const result = await history.read(id);

    expect(result?.contact).toEqual(CONTACT);
    expect(result?.messages.map((m) => [m.author, m.text])).toEqual([
      ['CUSTOMER', 'hola'],
      ['AGENT', 'buenas'],
      ['STAFF', 'ya voy'],
    ]);
  });

  it('una conversación que no existe da null', async () => {
    expect(await (await make()).history.read(randomUUID())).toBeNull();
  });
}

function attachmentCases(make: HistoryFactory): void {
  it('un adjunto sale marcado y sin bytes', async () => {
    const { history, seed } = await make();
    const id = await seed(CONTACT, [said('CUSTOMER', null, { attachment: true })]);

    const result = await history.read(id);

    expect(result?.messages).toEqual([{ author: 'CUSTOMER', text: null, hasAttachment: true }]);
  });
}

function filterCases(make: HistoryFactory): void {
  it('los mensajes del sistema no salen', async () => {
    const { history, seed } = await make();
    const id = await seed(CONTACT, [
      said('CUSTOMER', 'hola'),
      said('SYSTEM', 'Te atiende una persona'),
    ]);

    const result = await history.read(id);

    expect(result?.messages.map((m) => m.text)).toEqual(['hola']);
  });

  it('con 35 mensajes devuelve los 30 últimos', async () => {
    const { history, seed } = await make();
    const messages = Array.from({ length: 35 }, (_, i) => said('CUSTOMER', `mensaje ${String(i)}`));
    const id = await seed(CONTACT, messages);

    const result = await history.read(id);

    expect(result?.messages).toHaveLength(30);
    expect(result?.messages[0].text).toBe('mensaje 5');
    expect(result?.messages[29].text).toBe('mensaje 34');
  });
}

function agentCases(make: HistoryFactory): void {
  it('hasAgentMessage es verdadero si el agente ya habló', async () => {
    const { history, seed } = await make();
    const spoke = await seed(CONTACT, [said('CUSTOMER', 'hola'), said('AGENT', 'buenas')]);
    const silent = await seed({ ...CONTACT, phone: '+59170000004' }, [said('CUSTOMER', 'hola')]);

    expect((await history.read(spoke))?.hasAgentMessage).toBe(true);
    expect((await history.read(silent))?.hasAgentMessage).toBe(false);
  });

  it('un borrador del agente no cuenta como haber hablado', async () => {
    const { history, seed } = await make();
    const id = await seed(CONTACT, [
      said('CUSTOMER', 'hola'),
      said('AGENT', 'borrador', { delivered: false }),
    ]);

    const result = await history.read(id);

    expect(result?.hasAgentMessage).toBe(false);
    expect(result?.messages.map((m) => m.author)).toEqual(['CUSTOMER']);
  });
}

export function conversationHistoryContract(label: string, make: HistoryFactory): void {
  describe(`ConversationHistoryPort (${label}): lectura`, () => readCases(make));
  describe(`ConversationHistoryPort (${label}): adjuntos`, () => attachmentCases(make));
  describe(`ConversationHistoryPort (${label}): filtros`, () => filterCases(make));
  describe(`ConversationHistoryPort (${label}): agente`, () => agentCases(make));
}
