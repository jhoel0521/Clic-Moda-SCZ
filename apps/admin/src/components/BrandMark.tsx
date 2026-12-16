// Icono de la marca (tacón de perfil con un cursor de clic). Decorativo: el nombre va escrito al lado.
// Toma el color del texto (`currentColor`).
export default function BrandMark({ className = '', strokeWidth = 36 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="60 55 910 765"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M198 760 L160 760 L160 700 C160 560 150 460 118 375 C95 315 90 290 98 240 C110 180 150 120 203 85 L340 230 C400 300 440 380 500 470 C560 560 610 590 704 548 L880 630 C930 655 945 715 900 725 C820 742 700 758 620 758 C540 758 510 740 465 700" />
      <path d="M249 420 L465 630 L375 642 L420 765 L352 790 L310 672 L235 716 Z" />
    </svg>
  );
}
