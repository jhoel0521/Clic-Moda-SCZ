import { ChannelRejectedError } from '../application/ports/channel.port.js';
import { channelContract } from './channel.contract.js';
import { RecordingChannel } from './recording-channel.js';

channelContract('fake que graba', () => {
  const channel = new RecordingChannel();
  return { channel, received: (to) => channel.received(to) };
});

const message = { messageId: 'a1', to: '+59171234567', body: 'Hola' };

describe('RecordingChannel', () => {
  it('cuenta cada llamada', async () => {
    const channel = new RecordingChannel();

    await channel.send(message);
    await channel.send(message);

    expect(channel.calls).toHaveLength(2);
    expect(channel.callsTo('+59171234567')).toHaveLength(2);
  });

  it("failNext('reject') lanza ChannelRejectedError una vez", async () => {
    const channel = new RecordingChannel();
    channel.failNext('reject');

    await expect(channel.send(message)).rejects.toThrow(ChannelRejectedError);
    await expect(channel.send(message)).resolves.toBeDefined();
    expect(channel.calls).toHaveLength(2);
  });

  it("failNext('lost') lanza otro error, cuenta la llamada y no entrega", async () => {
    const channel = new RecordingChannel();
    channel.failNext('lost');

    const error = await channel.send(message).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ChannelRejectedError);
    expect(channel.calls).toHaveLength(1);
    expect(await channel.received('+59171234567')).toEqual([]);
  });
});
