import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  type MessageEvent,
} from '@nestjs/common';
import { normalizeIp } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import {
  LIVE_CHANGES,
  type LiveChangesPort,
} from '../../../shared/application/live/live-changes.port.js';
import { closeSignal } from '../../../shared/infrastructure/live/close-signal.js';
import { liveStream } from '../../../shared/infrastructure/live/live-stream.js';
import { FindPublicOrderIdUseCase } from '../../application/use-cases/find-public-order-id.use-case.js';

// El flujo que arma el guard para el método del controlador, guardado por petición.
const streams = new WeakMap<object, Observable<MessageEvent>>();

// El flujo que dejó `LiveOrderGuard` para esta petición.
export function liveStreamOf(request: Request): Observable<MessageEvent> {
  const stream = streams.get(request);
  if (!stream) throw new Error('LiveOrderGuard no preparó el flujo de esta petición');
  return stream;
}

// La IP de la clienta para los topes de conexiones: la de `X-Forwarded-For` normalizada (IPv6 por /64). Sin
// esa cabecera no se cuenta por IP, como en los límites de lectura (D4).
function ownerOf(request: Request): string | null {
  if (!request.headers['x-forwarded-for']) return null;
  return request.ip ? normalizeIp(request.ip) : null;
}

// Busca el pedido y toma el lugar del flujo antes de que Nest mande las cabeceras. Con cualquier
// interceptor global, Nest manda el 200 del SSE antes de que termine el método del controlador, así que el
// 404 y el 503 solo salen como JSON si fallan aquí, en un guard. El chat debe hacer lo mismo con el suyo.
@Injectable()
export class LiveOrderGuard implements CanActivate {
  constructor(
    private readonly findPublicOrderId: FindPublicOrderIdUseCase,
    @Inject(LIVE_CHANGES) private readonly changes: LiveChangesPort
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const signal = closeSignal(http.getResponse<Response>());
    const param = request.params.id;
    const { id: orderId } = await this.findPublicOrderId.execute({
      orderId: Array.isArray(param) ? (param[0] ?? '') : param,
    });
    const owner = ownerOf(request);
    streams.set(request, liveStream(this.changes, { topic: `order:${orderId}`, owner, signal }));
    return true;
  }
}
