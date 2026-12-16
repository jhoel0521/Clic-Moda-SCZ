import { Select as SelectPrimitive } from '@base-ui/react/select';
import { lazy, Suspense } from 'react';
import { cn } from '@/lib/utils';
import Icon from '../comunes/Icon';
import { FieldFrame, TRIGGER, triggerProps, useFieldIds, type FieldIds } from './field';
import { ITEM, POPUP, useDialogContainer } from './popup';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  // `""` es «sin valor»: con `placeholder` pasa a ser una opción elegible («Todas», «Todos»).
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  disabled?: boolean;
  className?: string;
}

// Con más opciones que esto, la lista trae buscador (Hick: más de ~10 opciones cuesta recorrerlas).
export const SEARCH_THRESHOLD = 10;

type Item = { value: string | null; label: string };

function toItems(options: SelectOption[], placeholder?: string): Item[] {
  const empty: Item[] = placeholder === undefined ? [] : [{ value: null, label: placeholder }];
  return [...empty, ...options];
}

// Lista desplegable con etiqueta, ayuda y error asociados. Teclado completo (flechas, escribir para buscar,
// Escape) y foco de vuelta al disparador al cerrar vienen de Base UI. Pasa a lista con buscador desde 11 opciones.
export function SelectField(props: SelectFieldProps) {
  if (props.options.length <= SEARCH_THRESHOLD) return <PlainSelect {...props} />;
  return (
    <Suspense fallback={<Pending {...props} />}>
      <ComboboxField {...props} />
    </Suspense>
  );
}

// La lista con buscador se descarga solo cuando hace falta (más de 10 opciones): los desplegables cortos no la cargan.
const ComboboxField = lazy(() => import('./combobox').then((module) => ({ default: module.ComboboxField })));

// Mientras llega la lista con buscador: el mismo campo, sin abrir.
function Pending({ label, options, value, placeholder, hint, error, className }: SelectFieldProps) {
  const ids = useFieldIds(hint, error);
  const shown = [{ value: '', label: placeholder ?? '' }, ...options].find((option) => option.value === value);
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error} labelFor={false}>
      <div aria-busy="true" className={cn(TRIGGER, 'text-muted', className)}>
        <span className="truncate">{shown?.label}</span>
        <Icon name="down" />
      </div>
    </FieldFrame>
  );
}

type TriggerProps = {
  ids: FieldIds;
  error?: string | null;
  className?: string;
  triggerRef: (el: HTMLElement | null) => void;
};

function Trigger({ ids, error, className, triggerRef }: TriggerProps) {
  return (
    <SelectPrimitive.Trigger ref={triggerRef} {...triggerProps(ids, error)} className={cn(TRIGGER, className)}>
      <SelectPrimitive.Value
        className="data-placeholder:text-muted min-w-0 flex-1 truncate"
        placeholder="Elige una opción"
      />
      <SelectPrimitive.Icon className="text-muted transition-transform duration-150 data-popup-open:rotate-180">
        <Icon name="down" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function OptionList({ items }: { items: Item[] }) {
  return (
    <SelectPrimitive.List>
      {items.map((item) => (
        <SelectPrimitive.Item key={item.value ?? 'vacío'} value={item.value} className={ITEM}>
          <SelectPrimitive.ItemText className="min-w-0 flex-1">{item.label}</SelectPrimitive.ItemText>
          <SelectPrimitive.ItemIndicator className="text-link absolute right-3">
            <Icon name="check" />
          </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
      ))}
    </SelectPrimitive.List>
  );
}

function Popup({ container, items }: { container: HTMLElement | null; items: Item[] }) {
  return (
    <SelectPrimitive.Portal container={container ?? undefined}>
      <SelectPrimitive.Positioner sideOffset={6} alignItemWithTrigger={false} positionMethod="fixed" className="z-50">
        <SelectPrimitive.Popup className={POPUP}>
          <OptionList items={items} />
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

function PlainSelect(props: SelectFieldProps) {
  const { label, options, value, onValueChange, placeholder, error, hint, disabled, className } = props;
  const ids = useFieldIds(hint, error);
  const { container, ref } = useDialogContainer();
  const items = toItems(options, placeholder);
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error} labelFor={false}>
      <SelectPrimitive.Root
        items={items}
        value={value === '' ? null : value}
        onValueChange={(next) => onValueChange(next ?? '')}
        disabled={disabled}
      >
        <Trigger ids={ids} error={error} className={className} triggerRef={ref} />
        <Popup container={container} items={items} />
      </SelectPrimitive.Root>
    </FieldFrame>
  );
}
