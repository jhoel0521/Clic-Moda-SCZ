import { expect, it } from 'vitest';
import { loginNotice } from './login-notices';

it('avisos de la entrada — cada código muestra su texto exacto', () => {
  expect(loginNotice('salio-de-todos')).toBe('Cerraste la sesión en todos tus dispositivos.');
  expect(loginNotice('sesion-ya-cerrada')).toBe(
    'Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo.'
  );
  expect(loginNotice('salio-sin-confirmar')).toContain('el servidor no respondió');
});

it('avisos de la entrada — un código desconocido, vacío o heredado no muestra nada', () => {
  for (const code of ['otro', '', null, undefined, 'constructor', '__proto__']) {
    expect(loginNotice(code)).toBeNull();
  }
});
