import { Header } from '@nestjs/common';

// Toda respuesta de cuenta es de una persona: nunca se guarda en una caché (D9).
export const NoStore = (): MethodDecorator => Header('Cache-Control', 'no-store');
