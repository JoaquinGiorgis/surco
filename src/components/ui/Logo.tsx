/** Isologo Surco: círculo pasto con tres surcos, el del medio cortado (public/brand). */
export function Logo({ className = "", size = 22 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[24px] font-bold leading-none tracking-display text-on-dark ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/isotipo.svg" alt="" width={size} height={size} />
      surco
    </span>
  );
}
