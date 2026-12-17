// Avisos que `/login` muestra según `?aviso=`. Un código desconocido no muestra nada.
export const LOGIN_NOTICES = {
  'salio-de-todos': 'Cerraste la sesión en todos tus dispositivos.',
  'sesion-ya-cerrada': 'Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo.',
  'salio-sin-confirmar':
    'Saliste de este dispositivo, pero el servidor no respondió. Si alguien más pudo usarlo, entra y toca «Salir de todos mis dispositivos».',
} as const;

export type LoginNoticeCode = keyof typeof LOGIN_NOTICES;

export const loginNotice = (code: string | null | undefined): string | null =>
  code && Object.hasOwn(LOGIN_NOTICES, code) ? LOGIN_NOTICES[code as LoginNoticeCode] : null;
