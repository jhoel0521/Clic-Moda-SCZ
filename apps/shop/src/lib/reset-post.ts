import { AccountUnavailableError, useResetLink, type AccountCallContext } from './account-api';
import { formRaw, formText, issuesByField } from './form-fields';

export type ResetOutcome =
  | { kind: 'done' }
  | { kind: 'expired' }
  | { kind: 'repaint'; banner: string | null; passwordError: string | null };

const BUSY = 'Hiciste varios intentos seguidos. Intenta de nuevo en unos minutos';
const FAILED = 'No pudimos guardar tu contraseña. Intenta otra vez';

const repaint = (banner: string | null, passwordError: string | null = null): ResetOutcome => ({
  kind: 'repaint',
  banner,
  passwordError,
});

// POST de /cuenta/nueva-clave (`t`, `clave`): usa el enlace una vez. No abre sesión.
export async function submitReset(ctx: AccountCallContext, form: FormData): Promise<ResetOutcome> {
  const token = formText(form, 't');
  if (!token) return { kind: 'expired' };
  try {
    const reply = await useResetLink(ctx, { token, password: formRaw(form, 'clave') });
    if (reply.status === 204 || reply.status === 200) return { kind: 'done' };
    if (reply.status === 404) return { kind: 'expired' };
    if (reply.status === 429) return repaint(BUSY);
    const issue = issuesByField(reply.body);
    const message = issue['password'] ?? issue['newPassword'];
    return reply.status === 422 && message ? repaint(null, message) : repaint(FAILED);
  } catch (error) {
    if (error instanceof AccountUnavailableError) return repaint(FAILED);
    throw error;
  }
}
