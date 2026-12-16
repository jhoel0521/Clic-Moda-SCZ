import { createHash } from 'node:crypto';

// La clave de un contador sin la ruta: el guard base la arma con la clase y el método, y aquí las
// rutas de entrada de clientas (registrarse, entrar, Google, enlace) comparten un solo cupo (D12).
export const sharedThrottleKey = (throttlerName: string, suffix: string): string =>
  createHash('sha256').update(`${throttlerName}-${suffix}`).digest('hex');
