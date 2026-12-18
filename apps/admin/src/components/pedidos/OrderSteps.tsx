import type { RefObject } from 'react';
import { stepsLine, subjectOfOrder, type StepMark } from '../../lib/delivery-steps';
import { deliveryStepText, type Order } from '../../lib/orders';
import Icon from '../comunes/Icon';

// El estado se lee por la forma y por el texto, nunca solo por el color: hecho (marca), actual (punto) o por hacer (vacío).
function Dot({ state }: { state: StepMark['state'] }) {
  const base = 'relative z-10 flex size-6 items-center justify-center rounded-full border-2';
  if (state === 'done') {
    return (
      <span aria-hidden="true" className={`${base} border-action bg-action text-on-action`}>
        <Icon name="check" className="size-3.5" />
      </span>
    );
  }
  const border = state === 'current' ? 'border-action' : 'border-border';
  return (
    <span aria-hidden="true" className={`${base} bg-surface ${border}`}>
      {state === 'current' && <span className="bg-action size-2.5 rounded-full" />}
    </span>
  );
}

// La raya que une cada paso con el anterior sale del centro del anterior y llega al suyo.
function Connector({ state }: { state: StepMark['state'] }) {
  const color = state === 'todo' ? 'bg-line' : 'bg-action';
  return <span aria-hidden="true" className={`absolute top-3 right-1/2 left-[-50%] h-0.5 ${color}`} />;
}

function Step({ mark, first }: { mark: StepMark; first: boolean }) {
  const label = mark.state === 'current' ? 'text-text font-bold' : 'text-muted font-medium';
  return (
    <li
      aria-current={mark.state === 'current' ? 'step' : undefined}
      className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5"
    >
      {!first && <Connector state={mark.state} />}
      <Dot state={mark.state} />
      <span className={`text-center text-xs leading-tight ${label}`}>{mark.label}</span>
    </li>
  );
}

// La fecha que respalda el texto del paso.
function stepDate(order: Order): string | null {
  if (order.deliveryStatus === 'RETURNED') return order.returnedAt;
  if (order.deliveryStatus === 'DELIVERED') return order.deliveredAt;
  return order.deliveryStatus === 'PENDING' ? order.paidAt : null;
}

// «Pagado hace 2 h», «Entregado el 15/12, 15:00»: solo se dice si agrega algo a lo que ya dice la línea.
function StepText({ order, current }: { order: Order; current: string | undefined }) {
  const text = deliveryStepText(order, Date.now());
  if (text === current) return null;
  const iso = stepDate(order);
  return <p className="text-center font-semibold">{iso ? <time dateTime={iso}>{text}</time> : text}</p>;
}

interface Props {
  order: Order;
  // Recibe el foco cuando ya no hay acción principal: es lo que se mira tras marcar el último paso.
  focusRef: RefObject<HTMLElement | null>;
}

// Los pasos en una línea (D8): «Pagado» y los pasos desde «Listo», con el actual marcado.
export default function OrderSteps({ order, focusRef }: Props) {
  const subject = subjectOfOrder(order);
  if (!subject) return null;
  const marks = stepsLine(subject);
  const current = marks.find((mark) => mark.state === 'current')?.label;
  return (
    <section
      ref={focusRef}
      data-order-steps
      tabIndex={-1}
      aria-label="Dónde está el pedido"
      className="flex flex-col gap-3"
    >
      <ol className="flex items-start">
        {marks.map((mark, index) => (
          <Step key={mark.key} mark={mark} first={index === 0} />
        ))}
      </ol>
      <StepText order={order} current={current} />
    </section>
  );
}
