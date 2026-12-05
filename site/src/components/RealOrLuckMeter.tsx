// The "Real or Luck?" meter: three-step gauge + discovery vs test side by side.
import type { RealOrLuck } from "../lib/realOrLuck";
import { BREAK_EVEN, pct, record, type Summary } from "../lib/stats";
import { Card } from "./ui";

const STEPS = [
  { key: "luck", label: "Luck", color: "bg-crit", icon: "✕" },
  { key: "maybe", label: "Maybe", color: "bg-warn", icon: "?" },
  { key: "real", label: "Real", color: "bg-good", icon: "✓" },
] as const;

function EraBox({ title, s }: { title: string; s: Summary }) {
  const beats = s.winPct > BREAK_EVEN;
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="text-xs text-muted">{title}</div>
      <div className="mt-1 text-2xl font-bold">{pct(s.winPct)}</div>
      <div className="tabular text-xs text-ink-2">
        {record(s)} · {s.n} bets
      </div>
      <div className={`mt-1 text-xs font-medium ${beats ? "text-good" : "text-ink-2"}`}>
        {s.n === 0 ? "No games" : beats ? "✓ Beat break-even" : "✕ Below break-even"}
      </div>
    </div>
  );
}

export function RealOrLuckMeter({ verdict, disc, test, discLabel, testLabel, note }: {
  verdict: RealOrLuck;
  disc: Summary;
  test: Summary;
  discLabel: string; // e.g. "1999–2015" or "2012-13 to 2018-19"
  testLabel: string;
  note?: string;
}) {
  // "Too few games" shows as the luck end of the meter.
  const active = verdict.level === "small" ? "luck" : verdict.level;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Real or Luck?</h2>
        <span className="text-sm font-semibold">{verdict.label}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5" role="img" aria-label={`Meter: ${verdict.label}`}>
        {STEPS.map((step) => {
          const on = step.key === active;
          return (
            <div key={step.key} className="text-center">
              <div className={`h-2.5 rounded-full ${on ? step.color : "bg-white/10"}`} />
              <div className={`mt-1 text-xs ${on ? "font-semibold text-ink" : "text-muted"}`}>
                {on && <span aria-hidden>{step.icon} </span>}
                {step.label}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-2">{verdict.sentence}</p>
      {note && (
        <p className="mt-2 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
          <span aria-hidden>⚠ </span>
          {note}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <EraBox title={`Discovery ${discLabel}`} s={disc} />
        <EraBox title={`Test ${testLabel}`} s={test} />
      </div>
    </Card>
  );
}
