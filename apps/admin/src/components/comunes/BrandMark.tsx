import { LOGO_FILES, LOGO_SIZES, MONOGRAM_PATH, MONOGRAM_VIEWBOX, type BrandVariant } from '../../lib/brand';

interface Props {
  variant?: BrandVariant;
  className?: string;
}

// Logo de Vera Shoes: úsalo siempre en lugar de dibujar la marca a mano. `monogram` es el «VS» con el color del
// texto; las demás versiones son el logo con nombre: `horizontal` y `vertical` sobre fondo claro, `-dark` sobre
// azul noche.
export default function BrandMark({ variant = 'monogram', className = '' }: Props) {
  if (variant !== 'monogram') {
    return <img src={LOGO_FILES[variant]} {...LOGO_SIZES[variant]} alt="Vera Shoes" className={className} />;
  }
  return (
    <svg viewBox={MONOGRAM_VIEWBOX} fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      <path fillRule="evenodd" d={MONOGRAM_PATH} />
    </svg>
  );
}
