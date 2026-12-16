import { useState } from 'react';
import { api, ApiError } from '../../lib/client-api';
import { safeNext } from '../../lib/session';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';
import { Field } from '../ui/field';
import { PasswordInput } from '../ui/password-input';

// 429: la API limita los intentos por correo (5 cada 15 minutos).
function loginMessage(failure: unknown): string {
  if (!(failure instanceof ApiError)) return 'No se pudo conectar con el servidor';
  if (failure.status === 429) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
  return failure.message;
}

function useLogin(next: string | undefined) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(email: string, password: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await api('POST', 'login', { email, password });
      window.location.assign(safeNext(next));
    } catch (failure) {
      setError(loginMessage(failure));
      setBusy(false);
    }
  }
  return { error, busy, submit };
}

interface FieldsProps {
  email: string;
  password: string;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
}

function LoginFields({ email, password, onEmail, onPassword }: FieldsProps) {
  return (
    <>
      <Field
        label="Correo"
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        value={email}
        onChange={(e) => onEmail(e.target.value)}
      />
      <PasswordInput
        label="Contraseña"
        autoComplete="current-password"
        value={password}
        onChange={(e) => onPassword(e.target.value)}
      />
    </>
  );
}

export default function LoginForm({ next }: { next?: string }) {
  const { error, busy, submit } = useLogin(next);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const onSubmit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    void submit(email, password);
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {error && <ErrorBanner>{error}</ErrorBanner>}
      <LoginFields email={email} password={password} onEmail={setEmail} onPassword={setPassword} />
      <Button type="submit" block disabled={busy || !email || !password}>
        {busy ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  );
}
