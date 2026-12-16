import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { call } from '../support/http.js';

export const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
export const PDF_HEAD = Buffer.from('%PDF-1.7\n');

// Una foto JPEG de `size` bytes (la firma y relleno).
export function jpeg(size: number): Buffer {
  return Buffer.concat([JPEG_HEAD, Buffer.alloc(size - JPEG_HEAD.length, 7)]);
}

let counter = 0;

export interface InboundFields {
  externalId?: string;
  phone?: string;
  name?: string;
  body?: string;
}

export interface InboundFile {
  bytes: Buffer;
  filename: string;
  contentType: string;
}

// POST /channel/simulator/inbound como el panel: multipart con los campos y un archivo opcional.
export function simulatorInbound(
  app: INestApplication<App>,
  token: string,
  fields: InboundFields = {},
  file?: InboundFile
): request.Test {
  const req = request(app.getHttpServer())
    .post('/channel/simulator/inbound')
    .set('Authorization', `Bearer ${token}`)
    .field('externalId', fields.externalId ?? `ext-${String(++counter)}`)
    .field('phone', fields.phone ?? '+59171234567');
  if (fields.name) req.field('name', fields.name);
  if (fields.body) req.field('body', fields.body);
  if (file)
    req.attach('file', file.bytes, { filename: file.filename, contentType: file.contentType });
  return req;
}

// Lee un cuerpo binario entero (supertest no lo junta solo para todos los tipos).
export const binary = (res: unknown, done: (error: Error | null, body: Buffer) => void): void => {
  const stream = res as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(chunks)));
};

export interface MessageBody {
  id: string;
  seq: number;
  direction: string;
  author: string;
  body: string | null;
  attachment: { id: string; contentType: string; sizeBytes: number } | null;
  status: string;
  failure: string | null;
}

export async function messagesOf(
  app: INestApplication<App>,
  token: string,
  conversationId: string
): Promise<MessageBody[]> {
  const res = await call(app, 'get', `/conversations/${conversationId}/messages`, token).expect(
    200
  );
  return res.body.messages;
}

// Vacía lo del canal entre casos sin tocar usuarios (iniciar sesión en cada caso gastaría el límite) y
// deja el agente encendido.
export async function resetChats(app: INestApplication<App>): Promise<void> {
  const db = app.get(DataSource);
  await db.query(
    'TRUNCATE conversations, chat_attachments, conversation_messages, simulator_deliveries CASCADE'
  );
  await db.query(
    'UPDATE channel_settings SET agent_enabled = true, changed_at = now(), changed_by = NULL WHERE id = 1'
  );
}
