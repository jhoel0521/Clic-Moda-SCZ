import { historyText, historyTime, type HistoryEntry } from '../../lib/delivery-steps';

function Entry({ entry, now }: { entry: HistoryEntry; now: number }) {
  return (
    <li className="flex flex-col gap-0.5">
      <span className="font-medium break-words">{historyText(entry)}</span>
      <span className="text-muted text-sm">
        <time dateTime={entry.at}>{historyTime(entry.at, now)}</time>
        {` · ${entry.by}`}
      </span>
    </li>
  );
}

interface Props {
  // Más reciente primero, como lo da la API; nulo mientras no se leyó (o si falló: el historial no es lo principal).
  items: HistoryEntry[] | null;
}

// Cada línea sale solo de `kind` y `detail`, con la hora y la persona (D8).
export default function OrderHistory({ items }: Props) {
  if (!items || items.length === 0) return null;
  const now = Date.now();
  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-3">
      <h2 id="history-title" className="text-lg font-bold">
        Historial
      </h2>
      <ol className="flex flex-col gap-3">
        {items.map((entry, index) => (
          <Entry key={`${entry.at}-${entry.kind}-${index}`} entry={entry} now={now} />
        ))}
      </ol>
    </section>
  );
}
