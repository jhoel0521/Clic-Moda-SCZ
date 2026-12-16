import type { BusinessTextKey } from './agent-values.js';

// Los seis textos genéricos del negocio (D8): sin montos, datos de pago, horarios ni direcciones inventados.
// Mientras el equipo no guarde el suyo, el agente usa estos. Ninguno lleva un número.
export const DEFAULT_BUSINESS_TEXTS: Readonly<Record<BusinessTextKey, string>> = {
  ENVIOS: 'Coordinamos el envío por este chat. Una persona del equipo te confirma cómo y cuándo.',
  PAGOS: 'Los datos para pagar te los pasa una persona del equipo.',
  CAMBIOS: 'Una persona del equipo te explica las condiciones de los cambios.',
  TALLAS: 'Para saber qué tallas hay de un modelo, el agente consulta la tienda en el momento.',
  HORARIOS: 'Una persona del equipo te confirma los horarios de atención.',
  DIRECCION: 'Una persona del equipo te pasa la dirección cuando la necesites.',
};
