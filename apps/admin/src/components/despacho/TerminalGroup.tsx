import { useEffect, useState } from 'react';
import { problemLine } from '../../lib/delivery-steps';
import { DISPATCH_TEXT, orderHref, terminalBatch, terminalButtonText, type DispatchItem } from '../../lib/dispatch';
import Icon from '../comunes/Icon';
import { Button, buttonVariants } from '../ui/button';
import { cardLinkId, TERMINAL_GROUP_ATTR } from './board-dom';
import { firstPairText, receiverOf } from './card-text';
import type { Failure } from './step-actions';

// El grupo «Terminal» al final de «Listos»: los pedidos de terminal salen juntos (D10). Las casillas guardan los
// desmarcados, así que un pedido nuevo entra marcado. El lote se fija al tocar «Llevar».

export interface TerminalGroupProps {
  items: DispatchItem[]; // los de terminal listos que se ven, en el orden del tablero
  unchecked: ReadonlySet<string>;
  flying: ReadonlySet<string>;
  failed: Record<string, Failure>;
  onToggle: (id: string) => void;
  onSend: (batch: DispatchItem[]) => void;
}

interface CheckProps {
  item: DispatchItem;
  checked: boolean;
  busy: boolean;
  onToggle: (id: string) => void;
}

const CHECK_STYLE =
  'peer border-border bg-surface checked:border-action checked:bg-action shadow-control size-6 ' +
  'cursor-[inherit] appearance-none rounded-md border-2 transition-colors';

// `aria-disabled` y un manejador que no hace nada: la casilla no cambia mientras el lote se envía.
function Check({ item, checked, busy, onToggle }: CheckProps) {
  return (
    <label className="relative flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        checked={checked}
        aria-label={`Llevar ${item.code}`}
        aria-disabled={busy || undefined}
        onChange={() => (busy ? undefined : onToggle(item.id))}
        className={CHECK_STYLE}
      />
      <Icon
        name="check"
        className="text-on-action pointer-events-none absolute inset-0 m-auto size-4 opacity-0 peer-checked:opacity-100"
      />
    </label>
  );
}

function Info({ item }: { item: DispatchItem }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <p className="flex items-baseline gap-2">
        <a id={cardLinkId(item.id)} href={orderHref(item.id)} className="font-bold underline-offset-4 hover:underline">
          {item.code}
        </a>
        <span className="text-muted truncate text-sm">{item.contact.city}</span>
      </p>
      <p className="text-muted truncate text-sm">{`${receiverOf(item)} · ${firstPairText(item)}`}</p>
    </div>
  );
}

// «Guardando…» mientras espera su turno, o lo que falló; en un pedido con problema, su motivo.
function rowNote(item: DispatchItem, waiting: boolean, failure: Failure | undefined): string | null {
  if (waiting) return DISPATCH_TEXT.saving;
  return failure?.text ?? (item.problem ? problemLine(item.problem) : null);
}

// «Guardando…» es una espera, no un error: sin icono y en tono apagado. El triángulo queda para lo que falló.
function Note({ text, waiting }: { text: string; waiting: boolean }) {
  if (waiting) return <p className="text-muted truncate pl-12 text-sm">{text}</p>;
  return (
    <p className="text-warning flex items-center gap-1.5 pl-12 text-sm font-semibold">
      <Icon name="alert" className="size-4 shrink-0" />
      <span className="truncate">{text}</span>
    </p>
  );
}

interface RowProps extends CheckProps {
  waiting: boolean;
  failure: Failure | undefined;
}

function Row({ item, waiting, failure, ...check }: RowProps) {
  const note = rowNote(item, waiting, failure);
  return (
    <li className="flex flex-col">
      <div className="flex items-center gap-1">
        {item.problem ? <span className="size-11 shrink-0" aria-hidden="true" /> : <Check item={item} {...check} />}
        <Info item={item} />
        {item.problem && (
          <a href={orderHref(item.id)} className={buttonVariants({ variant: 'secondary', size: 'card' })}>
            {DISPATCH_TEXT.seeOrder}
          </a>
        )}
      </div>
      {note && <Note text={note} waiting={waiting} />}
    </li>
  );
}

// El lote que se está enviando: se fija al tocar y se suelta cuando ya no queda ninguno en vuelo.
function useFrozenBatch(items: DispatchItem[], flying: ReadonlySet<string>) {
  const [frozen, setFrozen] = useState<DispatchItem[] | null>(null);
  const sending = items.some((item) => flying.has(item.id));
  useEffect(() => {
    if (frozen && !sending) setFrozen(null);
  }, [frozen, sending]);
  return { frozen, setFrozen, busy: frozen !== null || sending };
}

const GROUP_STYLE = 'border-line bg-surface shadow-card flex flex-col gap-2 rounded-2xl border p-3';

interface RowsProps extends Omit<TerminalGroupProps, 'onSend'> {
  busy: boolean;
}

function Rows({ items, unchecked, flying, failed, onToggle, busy }: RowsProps) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <Row
          key={item.id}
          item={item}
          checked={!unchecked.has(item.id) && !item.problem}
          busy={busy}
          waiting={flying.has(item.id)}
          failure={failed[item.id]}
          onToggle={onToggle}
        />
      ))}
    </ul>
  );
}

interface SendProps {
  batch: DispatchItem[];
  busy: boolean;
  onSend: () => void;
}

// `disabled` solo sin ninguno marcado; mientras envía, `aria-disabled` y tono más bajo (`aria-busy`).
function SendButton({ batch, busy, onSend }: SendProps) {
  return (
    <Button
      size="card"
      className="self-end aria-busy:opacity-60 aria-disabled:cursor-not-allowed"
      disabled={batch.length === 0}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={onSend}
    >
      {terminalButtonText(batch.length)}
    </Button>
  );
}

export default function TerminalGroup({ onSend, ...rest }: TerminalGroupProps) {
  const { items, unchecked, flying } = rest;
  const { frozen, setFrozen, busy } = useFrozenBatch(items, flying);
  if (items.length === 0 && !frozen) return null;
  const batch = frozen ?? terminalBatch(items, unchecked);
  const send = () => {
    if (busy || batch.length === 0) return;
    setFrozen(batch);
    onSend(batch);
  };
  return (
    <section {...{ [TERMINAL_GROUP_ATTR]: '' }} aria-labelledby="terminal-title" className={GROUP_STYLE}>
      <h3 id="terminal-title" className="font-bold">
        Terminal <span className="text-muted font-medium">{items.length}</span>
      </h3>
      <Rows {...rest} busy={busy} />
      <SendButton batch={batch} busy={busy} onSend={send} />
    </section>
  );
}
