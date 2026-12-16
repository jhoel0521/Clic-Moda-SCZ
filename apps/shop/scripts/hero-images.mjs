// Genera las fotos del banner de la portada (public/hero/) desde las dos fotos de origen, sin textos ni logo en el
// recorte: una horizontal (escritorio) y una vertical (teléfono).
// Uso: node scripts/hero-images.mjs <foto-escritorio> <foto-telefono>
// Requiere `sharp` (no es dependencia de la tienda: instalarlo aparte donde se corra). Escribe AVIF y WebP en los
// anchos de `src/lib/hero.ts`; los nombres, los anchos y las medidas de `CROPS` tienen que coincidir con los de allá.
//
// RECORTES (píxeles de la foto de origen). Con las fotos del banner «Nueva colección» (2720×1530 y 1530×2720, con el
// texto a la izquierda y arriba) el escritorio parte desde la zona de los zapatos (x = 1110) y el teléfono desde debajo
// de las líneas de bronce (y = 1440). Con otra foto, p. ej. calzado bajo en vertical 3:4 (1800×2400), pensar el recorte
// de escritorio como una franja centrada en el par y el de teléfono como el foto entera o un cuadrado; ajustar aquí y
// en `HERO_WIDE` y `HERO_TALL`.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CROPS = [
  {
    name: 'wide',
    source: 0,
    region: { left: 1110, top: 0, width: 1610, height: 1530 },
    widths: [800, 1200, 1610],
  },
  {
    name: 'tall',
    source: 1,
    region: { left: 0, top: 1440, width: 1530, height: 1280 },
    widths: [480, 720, 960, 1280],
  },
];
const FORMATS = [
  ['avif', { quality: 50, effort: 6 }],
  ['webp', { quality: 76, effort: 6 }],
];
const OUT = fileURLToPath(new URL('../public/hero/', import.meta.url));

const sources = process.argv.slice(2);
if (sources.length < 2) throw new Error('Faltan la foto de escritorio y la de teléfono');
const { default: sharp } = await import('sharp');

mkdirSync(OUT, { recursive: true });
for (const { name, source, region, widths } of CROPS)
  for (const width of widths)
    for (const [ext, options] of FORMATS)
      await sharp(sources[source])
        .extract(region)
        .resize({ width })
        .toFormat(ext, options)
        .toFile(`${OUT}hero-${name}-${width}.${ext}`);
console.log('Listo: public/hero/');
