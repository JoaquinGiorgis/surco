import { ArrowUpRight } from "lucide-react";
import { SidePanel } from "./SidePanel";

/** Panel provisorio de una pantalla que todavía no está hecha: dice qué va y en qué issue. */
export function Placeholder({ eyebrow, title, body, issue, side = "right" }: { eyebrow: string; title: string; body: string; issue: number; side?: "left" | "right" }) {
  return (
    <SidePanel side={side} label={title}>
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-grass-500">{eyebrow}</p>
      <h1 className="mt-2 text-[30px] font-bold leading-[1.1] tracking-title">{title}</h1>
      <p className="mt-3 text-[14px] leading-snug text-on-dark/80">{body}</p>
      <a
        href={`https://github.com/JoaquinGiorgis/surco/issues/${issue}`}
        target="_blank"
        rel="noreferrer"
        className="mt-5 inline-flex w-fit items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-2 text-[13px] font-bold hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-grass-500"
      >
        En construcción · issue #{issue} <ArrowUpRight size={15} aria-hidden />
      </a>
    </SidePanel>
  );
}
