import type { LucideIcon } from "lucide-react";
import Link from "next/link";

/** Figma "Nav/Item": activo = fondo claro + ícono verde. */
export function NavItem({ href, icon: Icon, label, active = false, badge }: { href: string; icon: LucideIcon; label: string; active?: boolean; badge?: number | string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex h-11 items-center gap-3 rounded-[12px] px-3.5 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-grass-500 ${
        active ? "bg-white/10 font-medium text-on-dark" : "text-on-dark/80 hover:bg-white/6 hover:text-on-dark"
      }`}
    >
      <Icon size={19} strokeWidth={1.9} className={active ? "text-grass-500" : "text-on-dark/68 group-hover:text-on-dark"} aria-hidden />
      <span className="flex-1 truncate">{label}</span>
      {badge !== undefined && <span className="rounded-full bg-nino px-1.5 font-mono text-[11px] font-bold leading-5 text-ink-900">{badge}</span>}
    </Link>
  );
}
