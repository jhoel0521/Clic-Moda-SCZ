import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { proxyLive } from './order-live-proxy';

type Handler = (request: http.IncomingMessage, response: http.ServerResponse) => void;

// Un servidor HTTP real que hace de API; cada prueba mira desde él si la conexión se cerró.
const servers: http.Server[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function startApi(handler: Handler) {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

// Se cumple cuando la API ve que la tienda cortó la conexión sin que la respuesta terminara.
function watchClose(response: http.ServerResponse): Promise<boolean> {
  return new Promise((resolve) => response.on('close', () => resolve(!response.writableFinished)));
}

const EVENT = (type: string): string => `event: ${type}\ndata: \n\n`;
const ask = (base: string, extra: Partial<Parameters<typeof proxyLive>[0]> = {}) =>
  proxyLive({
    id: '7K3M9QX2AB',
    clientIp: '203.0.113.7',
    signal: new AbortController().signal,
    base,
    ...extra,
  });

const decode = (chunk: Uint8Array | undefined): string => new TextDecoder().decode(chunk);
const STREAM = { 'Content-Type': 'text/event-stream' };

// Una API que abre el flujo con `ready` y anota si la tienda corta la conexión.
async function streamingApi(then: (response: http.ServerResponse) => void = () => undefined) {
  const seen = { closed: Promise.resolve(false) };
  const base = await startApi((_request, response) => {
    seen.closed = watchClose(response);
    response.writeHead(200, STREAM);
    response.write(EVENT('ready'));
    then(response);
  });
  return { base, seen };
}

// Una API que acepta la conexión y no contesta.
async function silentApi() {
  const seen = { closed: Promise.resolve(false) };
  const base = await startApi((_request, response) => {
    seen.closed = watchClose(response);
  });
  return { base, seen };
}

function relayCases(): void {
  it('SK Notice relayed at once: cada aviso llega cuando sale, sin esperar al siguiente', async () => {
    let secondSent = false;
    const { base } = await streamingApi((response) =>
      setTimeout(() => {
        secondSent = true;
        response.write(EVENT('changed'));
      }, 300)
    );
    const reader = (await ask(base)).body!.getReader();
    expect(decode((await reader.read()).value)).toBe(EVENT('ready'));
    expect(secondSent).toBe(false);
    expect(decode((await reader.read()).value)).toBe(EVENT('changed'));
    await reader.cancel();
  });

  it('un flujo que dura más que el plazo no se corta', async () => {
    const { base } = await streamingApi((response) =>
      setTimeout(() => response.end(EVENT('changed')), 400)
    );
    const text = await (await ask(base, { timeoutMs: 100 })).text();
    expect(text).toBe(EVENT('ready') + EVENT('changed'));
  });
}

function headerCases(): void {
  it('las cabeceras de D6: flujo, sin guardar, sin comprimir, noindex y sin referer', async () => {
    const { base } = await streamingApi();
    const reply = await ask(base);
    expect(reply.status).toBe(200);
    expect(reply.headers.get('content-type')).toBe('text/event-stream');
    expect(reply.headers.get('cache-control')).toBe('no-store, no-transform');
    expect(reply.headers.get('x-accel-buffering')).toBe('no');
    expect(reply.headers.get('x-robots-tag')).toBe('noindex');
    expect(reply.headers.get('referrer-policy')).toBe('no-referrer');
    await reply.body!.cancel();
  });
}

function errorCases(): void {
  it.each([
    [404, 404],
    [429, 429],
    [503, 503],
    [500, 503],
    [401, 503],
  ])('SK Error of the API: la API responde %i y la tienda %i, sin cuerpo', async (api, shop) => {
    const base = await startApi((_request, response) => response.writeHead(api).end('{"x":1}'));
    const reply = await ask(base);
    expect(reply.status).toBe(shop);
    expect(await reply.text()).toBe('');
  });

  it('SK Error of the API: una API que no responde en el plazo da 503 y la conexión se cierra', async () => {
    const { base, seen } = await silentApi();
    const reply = await ask(base, { timeoutMs: 100 });
    expect(reply.status).toBe(503);
    expect(await seen.closed).toBe(true);
  });

  it('una API caída da 503', async () => {
    expect((await ask('http://127.0.0.1:1')).status).toBe(503);
  });
}

function closingCases(): void {
  it('SK Page closed in the shop: si la clienta se va antes de las cabeceras, la API ve cerrarse la conexión', async () => {
    const { base, seen } = await silentApi();
    const page = new AbortController();
    const pending = ask(base, { signal: page.signal });
    await sleep(100);
    page.abort();
    expect((await pending).status).toBe(503);
    expect(await seen.closed).toBe(true);
  });

  it('SK Page closed in the shop: si se va después de las cabeceras, cancelar el cuerpo cierra la conexión', async () => {
    const { base, seen } = await streamingApi();
    const reader = (await ask(base)).body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(await seen.closed).toBe(true);
  });

  it('SK Page closed in the shop: si Astro aborta la señal con la respuesta ya empezada, también se cierra', async () => {
    const { base, seen } = await streamingApi();
    const page = new AbortController();
    await (await ask(base, { signal: page.signal })).body!.getReader().read();
    page.abort();
    expect(await seen.closed).toBe(true);
  });
}

function addressCases(): void {
  it('SK Address of the customer: la API recibe en X-Forwarded-For solo la IP de la clienta', async () => {
    let seen: string | string[] | undefined = 'sin llamada';
    const base = await startApi((request, response) => {
      seen = request.headers['x-forwarded-for'];
      response.writeHead(200, STREAM).end();
    });
    await (await ask(base)).text();
    expect(seen).toBe('203.0.113.7');
  });

  it('sin IP conocida no manda X-Forwarded-For', async () => {
    let seen: string | string[] | undefined = 'sin llamada';
    const base = await startApi((request, response) => {
      seen = request.headers['x-forwarded-for'];
      response.writeHead(200).end();
    });
    await (await ask(base, { clientIp: null })).text();
    expect(seen).toBeUndefined();
  });
}

describe('proxyLive: avisos', relayCases);
describe('proxyLive: cabeceras', headerCases);
describe('proxyLive: errores de la API', errorCases);
describe('proxyLive: página cerrada', closingCases);
describe('proxyLive: IP de la clienta', addressCases);
