import { attentionText } from '../../lib/dispatch';
import Icon from '../comunes/Icon';

// La franja «N necesitan atención» (D8): un toque deja a la vista solo esos pedidos y otro los devuelve todos. Sin
// avisos no se pinta, así que tampoco ocupa lugar.

const STRIP_STYLE =
  'border-warning bg-warning-soft text-warning mx-3 flex min-h-11 items-center gap-2 rounded-xl border px-3 ' +
  'text-left font-semibold lg:mx-0';

interface Props {
  count: number;
  active: boolean;
  onToggle: () => void;
}

export default function AlertStrip({ count, active, onToggle }: Props) {
  if (count === 0) return null;
  return (
    <button type="button" aria-pressed={active} onClick={onToggle} className={STRIP_STYLE}>
      <Icon name="alert" className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{attentionText(count)}</span>{' '}
      <span className="shrink-0 text-sm underline underline-offset-4">{active ? 'Ver todos' : 'Ver'}</span>
    </button>
  );
}
