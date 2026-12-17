// Avisos de las páginas de cuenta: viajan en `?aviso=` con un código fijo, nunca como texto libre.
export const NOTICE_TEXT = {
  'clave-nueva': 'Listo, entra con tu contraseña nueva',
  'google-error': 'No se pudo entrar con Google',
  'google-sin-verificar': 'Tu Google no confirmó tu correo. Entra con tu correo y contraseña',
  'sesion-vencida': 'Tu sesión venció. Entra otra vez',
  'lista-llena': 'Tu lista llegó a 100 productos. Quita alguno para guardar otro',
  'lista-error': 'No pudimos cambiar tu lista. Intenta otra vez',
  'pedido-no-agregado': 'No pudimos agregar este pedido',
  'carrito-fuera': 'Algunos pares de tu carrito anterior no entraron',
} as const;

export type NoticeCode = keyof typeof NOTICE_TEXT;

export const isNoticeCode = (code: string | null | undefined): code is NoticeCode =>
  !!code && Object.hasOwn(NOTICE_TEXT, code);

// Texto de un código, o null si no es uno de los fijos. `carrito-fuera` suma el tope de pares si se conoce.
export function noticeText(
  code: string | null | undefined,
  maxPairs?: number | null
): string | null {
  if (!isNoticeCode(code)) return null;
  if (code === 'carrito-fuera' && maxPairs) {
    return `${NOTICE_TEXT[code]}: puedes apartar hasta ${maxPairs} pares por pedido`;
  }
  return NOTICE_TEXT[code];
}
