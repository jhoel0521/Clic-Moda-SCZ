import { useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { SelectField } from '../ui/select';
import { CATEGORIES } from './tokens-data';
import { Group, Section } from './Section';

const FIT = [
  { value: 'cover', label: 'Recortar para llenar el formato' },
  { value: 'contain', label: 'Foto completa con fondo (logos)' },
];
const CATS = CATEGORIES.map((name) => ({ value: name.toLowerCase(), label: name }));

const STOCK = [
  { value: 'out', label: 'Agotadas' },
  { value: 'low', label: 'Stock bajo' },
];
const TYPES = [
  { value: 'withdraw', label: 'Retiro' },
  { value: 'sale', label: 'Venta' },
  { value: 'shrink', label: 'Merma o daño' },
];
const none = () => undefined;

function States() {
  return (
    <>
      <SelectField
        label="Categoría (con error)"
        value=""
        onValueChange={none}
        placeholder="Elige una"
        options={CATS.slice(0, 3)}
        error="Elige una categoría."
      />
      <SelectField
        label="Categoría (deshabilitado)"
        value="botas"
        onValueChange={none}
        options={CATS.slice(0, 3)}
        disabled
      />
    </>
  );
}

function Basics() {
  const [fit, setFit] = useState('cover');
  const [stock, setStock] = useState('');
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <SelectField
        label="Encuadre inicial"
        value={fit}
        onValueChange={setFit}
        options={FIT}
        hint="Se puede cambiar después."
      />
      <SelectField label="Stock" value={stock} onValueChange={setStock} placeholder="Todos" options={STOCK} />
      <States />
    </div>
  );
}

function Searchable() {
  const [category, setCategory] = useState('');
  return (
    <SelectField
      label="Categoría (12 opciones: trae buscador)"
      value={category}
      onValueChange={setCategory}
      placeholder="Todas"
      options={CATS}
    />
  );
}

function SheetExample({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState('withdraw');
  return (
    <Dialog variant="sheet" label="Retiro de ejemplo" onClose={onClose}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Retiro</h1>
        <SelectField label="Tipo" value={type} onValueChange={setType} options={TYPES} />
        <Button variant="secondary" data-safe block onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </Dialog>
  );
}

function InsideDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Abrir hoja de movimiento
      </Button>
      {open && <SheetExample onClose={() => setOpen(false)} />}
    </>
  );
}

export default function SelectsSection() {
  return (
    <Section
      id="desplegables"
      title="Desplegables"
      description="Reemplazan al select nativo: teclado completo (flechas, escribir para buscar, Escape), foco de vuelta al cerrar, opciones de 48 px."
    >
      <Basics />
      <Group title="Con buscador">
        <Searchable />
      </Group>
      <Group title="Dentro de un diálogo">
        <InsideDialog />
      </Group>
    </Section>
  );
}
