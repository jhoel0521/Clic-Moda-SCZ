import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Group, Section } from './Section';

const VARIANTS = ['primary', 'secondary', 'danger', 'ghost'] as const;
const LABEL = { primary: 'Guardar producto', secondary: 'Cancelar', danger: 'Borrar cuenta', ghost: 'Ver detalle' };

function Row({ title, props }: { title: string; props: { disabled?: boolean; loading?: boolean } }) {
  return (
    <Group title={title}>
      <div className="flex flex-wrap gap-3">
        {VARIANTS.map((variant) => (
          <Button key={variant} variant={variant} {...props}>
            {props.loading ? 'Guardando…' : LABEL[variant]}
          </Button>
        ))}
      </div>
    </Group>
  );
}

function Extras() {
  return (
    <>
      <Group title="Con ícono y de ancho completo">
        <div className="flex flex-col gap-3 sm:max-w-xs">
          <Button icon="plus">Registrar modelo</Button>
          <Button block variant="secondary" icon="download">
            Descargar imagen
          </Button>
        </div>
      </Group>
      <Group title="Solo ícono (el nombre va en la ayuda y en el lector de pantalla)">
        <div className="flex gap-2">
          <IconButton icon="pencil" label="Editar modelo" />
          <IconButton icon="share" label="Compartir" />
          <IconButton icon="trash" label="Borrar foto" tone="danger" />
          <IconButton icon="trash" label="Borrar foto (deshabilitado)" disabled />
        </div>
      </Group>
    </>
  );
}

export default function ButtonsSection() {
  return (
    <Section
      id="botones"
      title="Botones"
      description="Un solo botón principal por región. Todos miden 48 px de alto; cargando mantiene el ancho y evita el doble envío."
    >
      <Row title="Normal" props={{}} />
      <Row title="Deshabilitado" props={{ disabled: true }} />
      <Row title="Cargando" props={{ loading: true }} />
      <Extras />
    </Section>
  );
}
