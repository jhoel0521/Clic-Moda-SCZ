import { useEffect, useState } from 'react';
import { ApiError, api } from '../../lib/client-api';
import { variantUrl, type MediaItem } from '../../lib/media';
import {
  MAX_PHOTOS,
  append,
  colorOptions,
  colorValue,
  isDirty,
  move,
  movedMessage,
  photoErrors,
  remove,
  setColor,
  type PhotoEntry,
} from '../../lib/photos';
import { errorMessage } from '../../lib/types';
import { useMediaList, type MediaList } from '../imagenes/ImagePicker';
import { UploadForm } from '../imagenes/MediaBoard';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorBanner } from '../ui/alert';
import { IconButton } from '../ui/icon-button';
import { SelectField } from '../ui/select';

interface ProductWithPhotos {
  photos: PhotoEntry[];
  variants?: { color: string | null }[];
}

// Carga las fotos guardadas del producto: `saved` es lo que hay en la API y `current` lo que se está editando.
function useLoadedPhotos(productId: string) {
  const [saved, setSaved] = useState<PhotoEntry[] | null>(null);
  const [current, setCurrent] = useState<PhotoEntry[]>([]);
  const [colors, setColors] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  useEffect(() => {
    api<ProductWithPhotos>('GET', `catalog/products/${productId}`)
      .then((product) => {
        setSaved(product.photos);
        setCurrent(product.photos);
        setColors(colorOptions(product.variants ?? []));
      })
      .catch((error: unknown) => setProblems([errorMessage(error)]));
  }, [productId]);
  const reset = (photos: PhotoEntry[]) => {
    setSaved(photos);
    setCurrent(photos);
  };
  return { saved, current, colors, setCurrent, problems, setProblems, reset };
}

function usePhotos(productId: string) {
  const loaded = useLoadedPhotos(productId);
  const [announce, setAnnounce] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (next: PhotoEntry[], message = '') => {
    loaded.setCurrent(next);
    setAnnounce(message);
  };
  const save = async () => {
    setBusy(true);
    loaded.setProblems([]);
    try {
      const url = `catalog/products/${productId}/photos`;
      loaded.reset((await api<ProductWithPhotos>('PUT', url, { photos: loaded.current })).photos);
      setAnnounce('Fotos guardadas');
    } catch (failure) {
      const issues = failure instanceof ApiError ? failure.issues : [];
      loaded.setProblems(issues.length ? photoErrors(issues) : [errorMessage(failure)]);
    } finally {
      setBusy(false);
    }
  };
  return { ...loaded, announce, busy, change, save };
}

type PhotosState = ReturnType<typeof usePhotos>;

function PhotoActions({ item, index, total, state }: RowProps) {
  const shift = (delta: -1 | 1) =>
    state.change(move(state.current, index, delta), movedMessage(index + 1 + delta, total));
  const drop = () => state.change(remove(state.current, item.id), `Foto quitada: ${item.alt}`);
  return (
    <>
      <IconButton icon="up" label={`Subir la foto ${item.alt}`} disabled={index === 0} onClick={() => shift(-1)} />
      <IconButton
        icon="down"
        label={`Bajar la foto ${item.alt}`}
        disabled={index === total - 1}
        onClick={() => shift(1)}
      />
      <IconButton icon="trash" label={`Quitar la foto ${item.alt} del producto`} onClick={drop} className="ml-4" />
    </>
  );
}

interface RowProps {
  item: MediaItem;
  entry: PhotoEntry;
  index: number;
  total: number;
  state: PhotosState;
}

function ColorSelect({ entry, index, state }: { entry: PhotoEntry; index: number; state: PhotosState }) {
  if (state.colors.length === 0) return null;
  const options = state.colors.map((color) => ({ value: color, label: color }));
  const value = colorValue(entry.color, state.colors);
  const shown = value !== '' && !state.colors.includes(value) ? [...options, { value, label: value }] : options;
  const change = (next: string) => {
    const color = next === '' ? null : next;
    state.change(setColor(state.current, entry.mediaId, color), `Color de la foto ${index + 1}: ${color ?? 'todos'}`);
  };
  return (
    <div role="group" aria-label={`Foto ${index + 1}`}>
      <SelectField
        label="Color de la foto"
        value={value}
        options={shown}
        placeholder="Todos los colores"
        onValueChange={change}
      />
    </div>
  );
}

function PhotoSummary({ item, index }: { item: MediaItem; index: number }) {
  return (
    <>
      <img
        src={variantUrl(item, 'thumb')}
        alt=""
        width={320}
        height={320}
        className="size-16 shrink-0 rounded-lg object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{item.alt}</p>
        {index === 0 ? (
          <Badge tone="brand">Principal</Badge>
        ) : (
          <span className="text-muted text-sm">Foto {index + 1}</span>
        )}
      </div>
    </>
  );
}

function PhotoRow(props: RowProps) {
  const { item, index, entry } = props;
  return (
    <li className="border-line flex flex-col gap-2 rounded-xl border p-2">
      <div className="flex items-center gap-3">
        <PhotoSummary item={item} index={index} />
        <PhotoActions {...props} />
      </div>
      <ColorSelect entry={entry} index={index} state={props.state} />
    </li>
  );
}

function Chosen({ media, state }: { media: MediaList; state: PhotosState }) {
  const rows = state.current.flatMap((entry) => {
    const item = media.items?.find((found) => found.id === entry.mediaId);
    return item ? [{ entry, item }] : [];
  });
  if (rows.length === 0) return <p className="text-muted">Este producto todavía no tiene fotos.</p>;
  return (
    <ol className="flex flex-col gap-2" aria-label="Fotos del producto">
      {rows.map(({ entry, item }, index) => (
        <PhotoRow key={item.id} item={item} entry={entry} index={index} total={rows.length} state={state} />
      ))}
    </ol>
  );
}

function AddButton({ item, state, full }: { item: MediaItem; state: PhotosState; full: boolean }) {
  const add = () => state.change(append(state.current, item.id), `Foto agregada: ${item.alt}`);
  return (
    <button
      type="button"
      disabled={full}
      aria-label={`Agregar la foto ${item.alt}`}
      onClick={add}
      className="border-border block w-full overflow-hidden rounded-xl border disabled:opacity-40"
    >
      <img
        src={variantUrl(item, 'thumb')}
        alt=""
        width={320}
        height={320}
        loading="lazy"
        className="aspect-square w-full object-cover"
      />
    </button>
  );
}

function Available({ media, state }: { media: MediaList; state: PhotosState }) {
  const free = (media.items ?? []).filter((item) => !state.current.some((entry) => entry.mediaId === item.id));
  if (free.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Agregar desde las imágenes</h3>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {free.map((item) => (
          <li key={item.id}>
            <AddButton item={item} state={state} full={state.current.length >= MAX_PHOTOS} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problems({ problems }: { problems: string[] }) {
  return (
    <>
      {problems.map((text) => (
        <ErrorBanner key={text}>{text}</ErrorBanner>
      ))}
    </>
  );
}

function UploadNew({ onUploaded }: { onUploaded: (item: MediaItem) => void }) {
  return (
    <details>
      <summary className="text-link flex min-h-12 cursor-pointer items-center font-semibold underline underline-offset-4">
        Subir una imagen nueva
      </summary>
      <UploadForm onUploaded={onUploaded} />
    </details>
  );
}

function Intro() {
  return (
    <>
      <h2 className="text-lg font-bold">Fotos</h2>
      <p className="text-muted text-sm">
        La primera es la principal (hasta {MAX_PHOTOS}). Quitar una foto del producto no borra la imagen: sigue en
        Imágenes.
      </p>
    </>
  );
}

// Fotos del producto: elegir del módulo de imágenes, ordenar (la primera es la principal) y guardar.
// Va FUERA del formulario del producto (la subida trae su propio formulario y HTML no admite anidarlos).
export default function ProductPhotos({ productId }: { productId: string }) {
  const state = usePhotos(productId);
  const media = useMediaList();
  const dirty = state.saved !== null && isDirty(state.current, state.saved);
  const uploaded = (item: MediaItem) => {
    media.add(item);
    state.change(append(state.current, item.id), `Foto agregada: ${item.alt}`);
  };
  return (
    <Card className="flex flex-col gap-4 p-4">
      <Intro />
      <div role="status" aria-live="polite" className="sr-only">
        {state.announce}
      </div>
      <Problems problems={state.problems} />
      <Chosen media={media} state={state} />
      <Available media={media} state={state} />
      <UploadNew onUploaded={uploaded} />
      <Button disabled={!dirty || state.busy} icon="check" onClick={() => void state.save()}>
        {state.busy ? 'Guardando…' : 'Guardar fotos'}
      </Button>
    </Card>
  );
}
