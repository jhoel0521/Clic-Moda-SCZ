import { useState } from 'react';
import { Field } from '../ui/field';
import { PasswordInput } from '../ui/password-input';
import { TextAreaField } from '../ui/textarea';
import { Group, Section } from './Section';

export default function FieldsSection() {
  return (
    <Section
      id="campos"
      title="Campos de texto"
      description="Etiqueta visible arriba, ayuda y error abajo (el error lleva ícono y texto). 48 px de alto y 16 px de texto."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nombre del producto" placeholder="Bota Rosé" />
        <Field label="Precio (Bs)" inputMode="decimal" defaultValue="250" hint="Sin centavos si no los tiene." />
        <Group title="Foco (el anillo aparece con Tab)">
          <Field
            label="Con foco"
            defaultValue="Siempre visible"
            className="outline-action outline-3 outline-offset-2"
          />
        </Group>
        <Field label="Talla" defaultValue="3" error="Escribe una talla entre 20 y 48." />
        <Field label="SKU" defaultValue="BOT-38-NEG" disabled hint="Lo genera el sistema." />
        <Password />
        <Notes />
      </div>
    </Section>
  );
}

function Password() {
  return (
    <PasswordInput
      label="Contraseña"
      autoComplete="current-password"
      hint="El ojo la muestra u oculta; toda contraseña lleva este botón."
    />
  );
}

function Notes() {
  const [text, setText] = useState('Entrega en el showroom de lunes a sábado.');
  return (
    <TextAreaField
      label="Notas del pedido"
      value={text}
      onChange={(e) => setText(e.target.value)}
      hint="Las ve el equipo de Despacho."
    />
  );
}
