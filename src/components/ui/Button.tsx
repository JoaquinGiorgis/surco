import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "glass";
type Size = "sm" | "md";

// Figma "Button": pill, Helvetica bold, ícono a la izquierda.
const VARIANT: Record<Variant, string> = {
  primary: "bg-grass-500 text-ink-900 hover:brightness-110 active:brightness-95",
  secondary: "bg-on-dark text-ink-900 hover:bg-white active:bg-on-dark/90",
  glass: "border border-white/28 bg-ink-900/40 text-on-dark backdrop-blur-md hover:bg-white/10 active:bg-white/6",
};
const SIZE: Record<Size, string> = {
  sm: "h-9 gap-1.5 px-4 text-[13px]",
  md: "h-11 gap-2 px-5 text-[15px]",
};
const ICON: Record<Size, number> = { sm: 15, md: 18 };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
}

/** Clases del botón, para aplicarlas a un <Link> que navega (así no hace falta un botón con router.push). */
export const buttonClasses = (variant: Variant = "primary", size: Size = "md") =>
  `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full font-bold tracking-title transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-500 disabled:pointer-events-none disabled:opacity-45 ${VARIANT[variant]} ${SIZE[size]}`;
export const BUTTON_ICON_SIZE = ICON;

export function Button({ variant = "primary", size = "md", icon: Icon, type = "button", className = "", children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={`${buttonClasses(variant, size)} ${className}`} {...rest}>
      {Icon && <Icon size={ICON[size]} strokeWidth={2.25} aria-hidden />}
      {children}
    </button>
  );
}
