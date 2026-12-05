// Small reusable building blocks: cards, segmented buttons, selects, badges.
import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-surface p-4 sm:p-5 ${className}`}>
      {children}
    </section>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{children}</div>;
}

/** A row of buttons where exactly one is selected. */
export function Segmented<T extends string>({
  label, value, options, onChange,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      {label && <Label>{label}</Label>}
      <div className="flex rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-9 flex-1 rounded-lg px-2 text-sm transition-colors ${
              value === o.value ? "bg-accent font-semibold text-white" : "text-ink-2 hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const fieldClass =
  "h-10 w-full rounded-xl border border-white/10 bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent";

/** Dropdown. Values are strings; use "" for "any / no limit". */
export function Select({
  label, value, options, onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <Label>{label}</Label>
      <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Two number boxes: min and max. Empty box = no limit. */
export function RangeInput({
  label, min, max, onChange, placeholder = ["min", "max"], step = 0.5,
}: {
  label: string;
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
  placeholder?: [string, string];
  step?: number;
}) {
  const parse = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="number" inputMode="decimal" step={step} className={fieldClass} aria-label={`${label} minimum`}
          placeholder={placeholder[0]} value={min ?? ""} onChange={(e) => onChange(parse(e.target.value), max)}
        />
        <span className="text-muted">to</span>
        <input
          type="number" inputMode="decimal" step={step} className={fieldClass} aria-label={`${label} maximum`}
          placeholder={placeholder[1]} value={max ?? ""} onChange={(e) => onChange(min, parse(e.target.value))}
        />
      </div>
    </div>
  );
}

/** Collapsible group of filters. */
export function Section({ title, children, open = false, active = 0 }: {
  title: string; children: ReactNode; open?: boolean; active?: number;
}) {
  return (
    <details open={open} className="group border-t border-white/10 first:border-t-0">
      <summary className="flex cursor-pointer items-center justify-between py-3 text-sm font-semibold">
        <span>
          {title}
          {active > 0 && (
            <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-xs font-medium text-accent">{active}</span>
          )}
        </span>
        <span className="text-muted transition-transform group-open:rotate-180" aria-hidden>▾</span>
      </summary>
      <div className="grid gap-4 pb-4">{children}</div>
    </details>
  );
}

export type Verdict = "real" | "maybe" | "noise";

/** Verdict badge: color + icon + label (never color alone). */
export function VerdictBadge({ verdict, label }: { verdict: Verdict; label?: string }) {
  const style = {
    real: { icon: "✓", text: "Real edge", cls: "bg-good/15 text-good ring-good/40" },
    maybe: { icon: "?", text: "Maybe", cls: "bg-warn/15 text-warn ring-warn/40" },
    noise: { icon: "✕", text: "Noise", cls: "bg-white/5 text-ink-2 ring-white/15" },
  }[verdict];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${style.cls}`}>
      <span aria-hidden>{style.icon}</span>
      {label ?? style.text}
    </span>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-2xl font-bold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}
