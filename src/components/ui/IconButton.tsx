import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

/** Botón redondo de vidrio (Figma top bar: buscar, notificaciones, capas). `label` es obligatorio: no tiene texto visible. */
export function IconButton({
  icon: Icon,
  label,
  badge,
  className = "",
  type = "button",
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { icon: LucideIcon; label: string; badge?: number }) {
  return (
    <button
      type={type}
      aria-label={badge ? `${label} (${badge})` : label}
      title={label}
      className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/14 bg-ink-900/45 text-on-dark backdrop-blur-md transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-grass-500 ${className}`}
      {...rest}
    >
      <Icon size={19} strokeWidth={2} aria-hidden />
      {!!badge && (
        <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-nino px-1 font-mono text-[10px] font-bold text-ink-900" aria-hidden>
          {badge}
        </span>
      )}
    </button>
  );
}
