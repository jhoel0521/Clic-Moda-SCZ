import { useState } from 'react';
import { Checkbox } from '../ui/checkbox';
import { Option, OptionGroup } from '../ui/option';
import { Switch } from '../ui/switch';
import { Group, Section } from './Section';

function Options() {
  const [delivery, setDelivery] = useState('recojo');
  return (
    <OptionGroup legend="¿Cómo recibe el pedido?">
      <Option
        name="entrega"
        label="Recojo en el showroom"
        hint="Gratis, de lunes a sábado"
        checked={delivery === 'recojo'}
        onChange={() => setDelivery('recojo')}
      />
      <Option
        name="entrega"
        label="Delivery"
        hint="Se cobra aparte"
        checked={delivery === 'delivery'}
        onChange={() => setDelivery('delivery')}
      />
      <Option name="entrega" label="Envío a provincia (pronto)" disabled />
    </OptionGroup>
  );
}

function Switches() {
  const [active, setActive] = useState(true);
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium">Producto activo</span>
      <Switch label="Producto activo" checked={active} onChange={setActive} />
    </div>
  );
}

export default function ChoicesSection() {
  return (
    <Section
      id="opciones"
      title="Casillas, opciones e interruptor"
      description="Interruptor si el cambio se aplica al tocar; casilla si se guarda con «Guardar»; opciones si son de 2 a 5; desplegable si son más."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <Group title="Opciones">
          <Options />
        </Group>
        <Group title="Casillas">
          <Checkbox label="Avisar por WhatsApp" hint="Cuando el pedido salga" defaultChecked />
          <Checkbox label="Es una oferta de Live" />
          <Checkbox label="Casilla deshabilitada" disabled />
        </Group>
        <Group title="Interruptor">
          <Switches />
        </Group>
      </div>
    </Section>
  );
}
