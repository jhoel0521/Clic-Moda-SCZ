import { Alert } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty';
import { Skeleton } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { Group, Section } from './Section';

function Alerts() {
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="error">No se pudo guardar el pedido. Intenta de nuevo.</Alert>
      <Alert tone="warning">Quedan 2 pares de la talla 38.</Alert>
      <Alert tone="success">Comprobante recibido: el pedido pasa a Pagado.</Alert>
      <Alert tone="info">Los pedidos sin pago se liberan a las 24 horas.</Alert>
    </div>
  );
}

function Badges() {
  return (
    <div className="flex flex-wrap gap-2">
      <Badge tone="success">Pagado</Badge>
      <Badge tone="warning">Últimas unidades</Badge>
      <Badge tone="danger">Agotada</Badge>
      <Badge tone="brand">Principal</Badge>
      <Badge>Borrador</Badge>
    </div>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}

function ToastDemo() {
  const toast = useToast();
  return (
    <Button
      variant="secondary"
      onClick={() => toast('Producto guardado', { label: 'Deshacer', onAction: () => toast('Cambio deshecho') })}
    >
      Mostrar un mensaje breve
    </Button>
  );
}

function Empty() {
  return (
    <EmptyState title="Aún no hay pedidos" icon="receipt">
      <p className="text-muted">Cuando una clienta confirme su pedido aparecerá aquí.</p>
    </EmptyState>
  );
}

export default function FeedbackSection() {
  return (
    <Section
      id="avisos"
      title="Avisos, etiquetas, vacíos y carga"
      description="Cada estado dice qué pasó y qué hacer; nunca solo con color."
    >
      <Group title="Avisos en la página">
        <Alerts />
      </Group>
      <Group title="Etiquetas de estado">
        <Badges />
      </Group>
      <Group title="Mensaje breve (6 s, se queda si el cursor o el foco están encima)">
        <ToastDemo />
      </Group>
      <Group title="Cargando (esqueleto con la forma del contenido)">
        <Loading />
      </Group>
      <Group title="Vacío">
        <Empty />
      </Group>
    </Section>
  );
}
