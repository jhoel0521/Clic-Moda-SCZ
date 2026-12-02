import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Env } from '../config/env.schema.js';

const EXPRESS_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isSubnet(entry: string): boolean {
  const [address, prefix, ...rest] = entry.split('/');
  const version = isIP(address ?? '');
  if (rest.length > 0 || version === 0 || prefix === undefined || !/^\d+$/.test(prefix)) {
    return false;
  }
  return Number(prefix) <= (version === 4 ? 32 : 128);
}

function isTrustEntry(entry: string): boolean {
  return EXPRESS_NAMES.has(entry) || isIP(entry) !== 0 || isSubnet(entry);
}

// Interpreta TRUST_PROXY: número de saltos, true/false o lista de direcciones, subredes y nombres de Express.
export function parseTrustProxy(raw: string): boolean | number | string[] {
  const value = raw.trim();
  if (/^\d+$/.test(value)) return Number(value);
  if (value === 'true') return true;
  if (value === 'false') return false;
  const entries = value.split(',').map((entry) => entry.trim());
  const invalid = entries.find((entry) => !isTrustEntry(entry));
  if (invalid !== undefined) throw new Error(`TRUST_PROXY: entrada inválida "${invalid}"`);
  return entries;
}

// Avisa una sola vez por llamada a configureHttp si llega X-Forwarded-For desde una dirección sin confianza.
function warnUntrustedForwarding(app: NestExpressApplication) {
  const logger = new Logger('TrustProxy');
  let warned = false;
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!warned && req.headers['x-forwarded-for']) {
      const trusts = app.getHttpAdapter().getInstance().get('trust proxy fn');
      if (!trusts(req.socket.remoteAddress, 0)) {
        warned = true;
        logger.warn(
          'Llegó X-Forwarded-For desde una dirección en la que no se confía (TRUST_PROXY)'
        );
      }
    }
    next();
  };
}

export function configureHttp(app: NestExpressApplication, config: ConfigService<Env, true>): void {
  app.set('trust proxy', parseTrustProxy(config.get('TRUST_PROXY', { infer: true })));
  app.use(warnUntrustedForwarding(app));
}
