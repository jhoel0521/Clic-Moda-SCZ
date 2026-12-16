import { ChannelRejectedError, type ChannelPort } from '../application/ports/channel.port.js';
import type { Delivery } from './recording-channel.js';

export interface ChannelHarness {
  channel: ChannelPort;
  received(to: string): Promise<Delivery[]>;
}

type Factory = () => Promise<ChannelHarness> | ChannelHarness;

const TO = '+59171234567';
const MESSAGE_ID = '3f1b8f0e-5f0a-4d9c-8d4a-7f4a2e6c9b10';

function deliveryCases(make: Factory): void {
  it('envía un texto y el destino lo recibe una vez, con el id que devolvió el envío', async () => {
    const { channel, received } = await make();

    const { providerMessageId } = await channel.send({
      messageId: MESSAGE_ID,
      to: TO,
      body: 'Hola',
    });

    expect(await received(TO)).toEqual([{ providerMessageId, body: 'Hola' }]);
  });

  it('el cuerpo llega igual, con saltos de línea y emojis', async () => {
    const { channel, received } = await make();
    const body = 'Hola 🙂\nTenemos la 37 en beige\n\n¿La reservo?';

    await channel.send({ messageId: MESSAGE_ID, to: TO, body });

    expect((await received(TO))[0]?.body).toBe(body);
  });
}

function repeatAndRejectCases(make: Factory): void {
  it('dos envíos del mismo mensaje dan el mismo id del canal', async () => {
    const { channel } = await make();
    const message = { messageId: MESSAGE_ID, to: TO, body: 'Hola' };

    const [one, two] = [await channel.send(message), await channel.send(message)];

    expect(two.providerMessageId).toBe(one.providerMessageId);
  });

  it('un destino inválido lanza ChannelRejectedError y no entrega nada', async () => {
    const { channel, received } = await make();

    const send = channel.send({ messageId: MESSAGE_ID, to: '71234567', body: 'Hola' });

    await expect(send).rejects.toThrow(ChannelRejectedError);
    expect(await received('71234567')).toEqual([]);
  });
}

// Contrato del puerto ChannelPort: lo cumplen el fake, el simulador y, después, el adaptador real.
export function channelContract(label: string, make: Factory): void {
  describe(`ChannelPort (${label})`, () => {
    describe('entrega', () => deliveryCases(make));
    describe('repetir y rechazar', () => repeatAndRejectCases(make));
  });
}
