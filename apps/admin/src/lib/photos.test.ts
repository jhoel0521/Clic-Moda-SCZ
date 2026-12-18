import { describe, expect, it } from 'vitest';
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
} from './photos';

const entry = (mediaId: string, color: string | null = null) => ({ mediaId, color });
const ids = (...list: string[]) => list.map((id) => entry(id));

describe('move', () => {
  it('sube y baja una posición, con el color de cada foto', () => {
    expect(move(ids('a', 'b', 'c'), 2, -1)).toEqual(ids('a', 'c', 'b'));
    expect(move([entry('a', 'Beige'), entry('b')], 0, 1)).toEqual([entry('b'), entry('a', 'Beige')]);
  });

  it('en los extremos no cambia nada y no modifica la lista original', () => {
    const list = ids('a', 'b');

    expect(move(list, 0, -1)).toEqual(ids('a', 'b'));
    expect(move(list, 1, 1)).toEqual(ids('a', 'b'));
    expect(move(list, 5, 1)).toEqual(ids('a', 'b'));
    expect(list).toEqual(ids('a', 'b'));
  });
});

describe('append y remove', () => {
  it('agrega al final sin repetir y para todos los colores', () => {
    expect(append(ids('a'), 'b')).toEqual([entry('a'), entry('b', null)]);
    expect(append(ids('a'), 'a')).toEqual(ids('a'));
  });

  it(`no pasa de ${MAX_PHOTOS} fotos`, () => {
    const full = ids(...Array.from({ length: MAX_PHOTOS }, (_, i) => `f${i}`));

    expect(append(full, 'nueva')).toEqual(full);
  });

  it('quitar saca solo esa foto', () => {
    expect(remove(ids('a', 'b', 'c'), 'b')).toEqual(ids('a', 'c'));
  });
});

describe('color de la foto', () => {
  it('setColor cambia solo la foto indicada y null vuelve a todos los colores', () => {
    const list = setColor(ids('a', 'b'), 'b', 'Beige');

    expect(list).toEqual([entry('a'), entry('b', 'Beige')]);
    expect(setColor(list, 'b', null)).toEqual(ids('a', 'b'));
  });

  it('colorOptions no repite los colores que solo cambian en mayúsculas o espacios al borde', () => {
    const variants = [{ color: 'Negro' }, { color: ' negro ' }, { color: 'Beige' }, { color: null }, { color: '  ' }];

    expect(colorOptions(variants)).toEqual(['Negro', 'Beige']);
    expect(colorOptions([{ color: 'Cafe' }, { color: 'Café' }])).toEqual(['Cafe', 'Café']);
  });

  it('un producto sin colores no ofrece ninguno', () => {
    expect(colorOptions([{ color: null }])).toEqual([]);
  });

  it('colorValue elige la opción del mismo color o deja el color tal cual', () => {
    expect(colorValue(null, ['Negro'])).toBe('');
    expect(colorValue('negro ', ['Negro'])).toBe('Negro');
    expect(colorValue('Rojo', ['Negro'])).toBe('Rojo');
  });
});

describe('isDirty', () => {
  it('detecta cambios de contenido, de orden y de color', () => {
    expect(isDirty(ids('a', 'b'), ids('a', 'b'))).toBe(false);
    expect(isDirty(ids('b', 'a'), ids('a', 'b'))).toBe(true);
    expect(isDirty(ids('a'), ids('a', 'b'))).toBe(true);
    expect(isDirty([entry('a', 'Beige')], ids('a'))).toBe(true);
  });
});

describe('mensajes', () => {
  it('anuncia la posición y cuándo pasa a ser la principal', () => {
    expect(movedMessage(2, 3)).toBe('Foto movida a la posición 2 de 3');
    expect(movedMessage(1, 3)).toBe('Foto movida a la posición 1: ahora es la principal');
  });

  it('convierte photos.N y photos.N.color de la API en "Foto N+1"', () => {
    expect(
      photoErrors([
        { field: 'photos.1', message: 'La imagen no existe o no está publicada' },
        { field: 'photos.0.color', message: 'Ese color no es de este producto' },
        { field: 'otro', message: 'Algo más' },
      ])
    ).toEqual([
      'Foto 2: La imagen no existe o no está publicada',
      'Foto 1: Ese color no es de este producto',
      'Algo más',
    ]);
  });
});
