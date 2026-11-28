"use client";
import { useRef, type KeyboardEvent } from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** texto para lectores de pantalla si `label` es corto (p. ej. "Sáb 05" → "sábado 5, día crítico") */
  ariaLabel?: string;
}

/** Selector tipo pill (Figma top bar: Hoy · Mañana · Jue 03 · 16 días). Radiogroup con flechas. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + options.length) % options.length;
    onChange(options[j].value);
    refs.current[j]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex h-10 items-center gap-0.5 rounded-full border border-white/14 bg-ink-900/45 p-1 backdrop-blur-md ${className}`}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.ariaLabel}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={`h-full whitespace-nowrap rounded-full px-3 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-grass-500 ${
              on ? "bg-grass-500 font-bold text-ink-900" : "text-on-dark/80 hover:bg-white/8 hover:text-on-dark"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
