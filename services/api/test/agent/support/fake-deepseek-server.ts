import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

// Lo que el servidor falso responde a la siguiente petición.
export type FakeReply =
  | { kind: 'text'; text: string; usage?: Record<string, unknown> }
  | { kind: 'toolCalls'; calls: { name: string; arguments: string }[] }
  | { kind: 'status'; status: number }
  | { kind: 'broken' }
  | { kind: 'wait'; ms: number };

export interface RecordedRequest {
  readonly path: string;
  readonly headers: IncomingMessage['headers'];
  readonly raw: string;
  readonly body: Record<string, unknown>;
}

const DEFAULT_USAGE = { prompt_tokens: 20, completion_tokens: 5 };

function completion(message: Record<string, unknown>, finish: string, usage = DEFAULT_USAGE) {
  return { choices: [{ index: 0, message, finish_reason: finish }], usage };
}

function bodyOf(reply: FakeReply): unknown {
  if (reply.kind === 'text') {
    const usage = { ...DEFAULT_USAGE, ...reply.usage } as typeof DEFAULT_USAGE;
    return completion({ role: 'assistant', content: reply.text }, 'stop', usage);
  }
  if (reply.kind !== 'toolCalls') return null;
  const tool_calls = reply.calls.map((call, index) => ({
    id: `call_${String(index + 1)}`,
    type: 'function',
    function: call,
  }));
  return completion({ role: 'assistant', content: null, tool_calls }, 'tool_calls');
}

function send(response: ServerResponse, reply: FakeReply): void {
  if (reply.kind === 'status') {
    response.writeHead(reply.status).end('{"error":"fallo"}');
    return;
  }
  if (reply.kind === 'broken') {
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"choices": [');
    return;
  }
  if (reply.kind === 'wait') return;
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(bodyOf(reply)));
}

// Un servidor HTTP local que imita `/chat/completions` de DeepSeek (nunca sale a internet).
export class FakeDeepSeekServer {
  readonly requests: RecordedRequest[] = [];
  private readonly replies: FakeReply[] = [];
  private readonly server: Server;
  private readonly pending = new Set<ServerResponse>();

  constructor() {
    this.server = createServer((request, response) => this.handle(request, response));
  }

  reply(...replies: FakeReply[]): void {
    this.replies.push(...replies);
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`;
  }

  async stop(): Promise<void> {
    for (const response of this.pending) response.destroy();
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private handle(request: IncomingMessage, response: ServerResponse): void {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      this.requests.push({
        ...{ path: request.url ?? '', headers: request.headers, raw },
        body: JSON.parse(raw || '{}') as Record<string, unknown>,
      });
      const reply = this.replies.shift() ?? { kind: 'status', status: 500 };
      this.pending.add(response);
      response.on('close', () => this.pending.delete(response));
      send(response, reply);
    });
  }
}
