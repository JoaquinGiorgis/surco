/** Logo de la app (Figma: punto verde + "surco"). */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[24px] font-bold leading-none tracking-display text-on-dark ${className}`}>
      <span className="h-5 w-5 rounded-full bg-grass-500" aria-hidden />
      surco
    </span>
  );
}
