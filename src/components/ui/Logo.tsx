/** Isotipo oficial (public/brand/isotipo.svg): círculo pasto con tres surcos, el del medio cortado. */
export function Isotipo({ className = "" }: { className?: string }) {
  return (
    // el recorte circular va por CSS (sin clipPath con id, que se duplicaría con varios logos en la página)
    <svg viewBox="0 0 64 64" className={`overflow-hidden rounded-full ${className}`} aria-hidden focusable="false">
      <rect width="64" height="64" fill="#3CCB4E" />
      <g stroke="#0A0D0A" strokeWidth="7" strokeLinecap="round">
        <line x1="-8.8" y1="43.47" x2="56.74" y2="-2.41" />
        <line x1="-0.77" y1="54.94" x2="33.23" y2="31.14" />
        <line x1="40.6" y1="25.98" x2="64.77" y2="9.06" />
        <line x1="7.26" y1="66.41" x2="72.8" y2="20.53" />
      </g>
    </svg>
  );
}

/** Logo de la app: isotipo + "surco". Escala con el tamaño de letra (`text-[40px]`, etc.). */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[0.4em] text-[24px] font-bold leading-none tracking-display text-on-dark ${className}`}>
      <Isotipo className="h-[0.95em] w-[0.95em] shrink-0" />
      surco
    </span>
  );
}
