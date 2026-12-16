import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { cn } from '@/lib/utils';
import Icon from '../comunes/Icon';
import { FieldFrame, TRIGGER, triggerProps, useFieldIds, type FieldIds } from './field';
import { ITEM, POPUP_SEARCH, useDialogContainer } from './popup';
import type { SelectFieldProps, SelectOption } from './select';

type Item = { value: string; label: string };

// Lista con buscador: el disparador se ve como el desplegable y el campo de búsqueda va dentro de la lista
// (Base UI «input inside popup»). Filtra sin distinguir mayúsculas ni tildes y avisa cuando no hay resultados.
type TriggerProps = {
  ids: FieldIds;
  error?: string | null;
  className?: string;
  triggerRef: (el: HTMLElement | null) => void;
};

function Trigger({ ids, error, className, triggerRef }: TriggerProps) {
  return (
    <ComboboxPrimitive.Trigger ref={triggerRef} {...triggerProps(ids, error)} className={cn(TRIGGER, className)}>
      <span className="min-w-0 flex-1 truncate">
        <ComboboxPrimitive.Value placeholder="Elige una opción" />
      </span>
      <ComboboxPrimitive.Icon className="text-muted transition-transform duration-150 data-popup-open:rotate-180">
        <Icon name="down" />
      </ComboboxPrimitive.Icon>
    </ComboboxPrimitive.Trigger>
  );
}

function Results() {
  return (
    <>
      <ComboboxPrimitive.Empty className="text-muted px-4 py-6 text-center text-base empty:hidden">
        No hay resultados.
      </ComboboxPrimitive.Empty>
      <ComboboxPrimitive.List className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 empty:p-0">
        {(item: Item) => (
          <ComboboxPrimitive.Item key={item.value || 'vacío'} value={item} className={ITEM}>
            <span className="min-w-0 flex-1">{item.label}</span>
            <ComboboxPrimitive.ItemIndicator className="text-link absolute right-3">
              <Icon name="check" />
            </ComboboxPrimitive.ItemIndicator>
          </ComboboxPrimitive.Item>
        )}
      </ComboboxPrimitive.List>
    </>
  );
}

function Popup({ container, label }: { container: HTMLElement | null; label: string }) {
  return (
    <ComboboxPrimitive.Portal container={container ?? undefined}>
      <ComboboxPrimitive.Positioner sideOffset={6} positionMethod="fixed" className="z-50">
        <ComboboxPrimitive.Popup className={POPUP_SEARCH} aria-label={label}>
          <SearchBox />
          <Results />
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

export function ComboboxField(props: SelectFieldProps) {
  const { label, options, value, onValueChange, placeholder, error, hint, disabled, className } = props;
  const ids = useFieldIds(hint, error);
  const { container, ref } = useDialogContainer();
  const items: Item[] = placeholder === undefined ? options : [{ value: '', label: placeholder }, ...options];
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error} labelFor={false}>
      <ComboboxPrimitive.Root
        items={items}
        value={items.find((item) => item.value === value) ?? null}
        onValueChange={(next: Item | null) => onValueChange(next?.value ?? '')}
        itemToStringLabel={(item: Item) => item.label}
        isItemEqualToValue={(a: Item, b: Item) => a.value === b.value}
        disabled={disabled}
      >
        <Trigger ids={ids} error={error} className={className} triggerRef={ref} />
        <Popup container={container} label={label} />
      </ComboboxPrimitive.Root>
    </FieldFrame>
  );
}

function SearchBox() {
  return (
    <div className="border-line relative border-b p-1.5">
      <Icon name="search" className="text-muted pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2" />
      <ComboboxPrimitive.Input
        placeholder="Buscar…"
        aria-label="Buscar en la lista"
        className="bg-bg-soft placeholder:text-muted focus-visible:outline-action min-h-12 w-full rounded-md pr-3 pl-10 text-base outline-none focus-visible:outline-3 focus-visible:outline-offset-0"
      />
    </div>
  );
}

export type { SelectOption };
