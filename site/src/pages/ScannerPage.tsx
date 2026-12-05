// Trend Scanner: "Held Up vs Fell Apart" leaderboard from Phase 2, Part B.
import { useState } from "react";
import { Card } from "../components/ui";
import type { ScannerData, ScannerTrend } from "../lib/data";
import type { AnyConfig } from "../lib/sports";
import { pct, record } from "../lib/stats";

const TABS = [
  { key: "held up", label: "Held up", icon: "✓", cls: "text-good" },
  { key: "faded", label: "Faded", icon: "↘", cls: "text-warn" },
  { key: "fell apart", label: "Fell apart", icon: "✕", cls: "text-[#f08a8a]" },
] as const;

function Big({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="text-3xl font-extrabold tracking-tight">{value}</div>
      <div className="mt-1 text-xs leading-snug text-ink-2">{label}</div>
    </div>
  );
}

function TrendRow({ t, config }: { t: ScannerTrend; config: AnyConfig }) {
  const f = config.scannerFilters(t.filters, t.market, t.side);
  const sideText = t.market === "ats" ? `${t.side} · spread` : `${t.side} · total`;
  const tab = TABS.find((x) => x.key === t.outcome)!;
  return (
    <li className="rounded-xl bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-snug">{t.filters.join(" + ")}</div>
          <div className="mt-0.5 text-xs uppercase tracking-wide text-muted">{sideText}</div>
        </div>
        <span className={`shrink-0 text-xs font-semibold ${tab.cls}`}>
          <span aria-hidden>{tab.icon} </span>
          {tab.label}
        </span>
      </div>
      <div className="tabular mt-2 flex items-center gap-2 text-sm">
        <span className="font-bold">{pct(t.discovery.win_pct)}</span>
        <span className="text-muted">→</span>
        <span className="font-bold">{pct(t.test.win_pct)}</span>
        <span className="ml-auto text-xs text-ink-2">
          {record(t.discovery)} → {record(t.test)}
        </span>
      </div>
      <a href={config.builderLink(f)} className="mt-2 inline-block text-xs font-semibold text-accent hover:underline">
        Open in Trend Builder →
      </a>
    </li>
  );
}

export function ScannerPage({ config, scanner }: { config: AnyConfig; scanner: ScannerData }) {
  const s = scanner.summary;
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("held up");
  const list = scanner.leaderboard
    .filter((t) => t.outcome === tab)
    .sort((a, b) => b.discovery.win_pct - a.discovery.win_pct);
  const count = (k: string) => scanner.leaderboard.filter((t) => t.outcome === k).length;
  const pct0 = (x: number) => `${Math.round(x * 100)}%`;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold">{config.label} Trend Scanner</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-2">
          We tried every combination of up to 3 filters, the way "trend" sites do. We ranked them using only{" "}
          {s.discovery}, then checked them on {s.test}, seasons the scanner never saw.
        </p>
      </div>

      <Card>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Big value={s.n_tests.toLocaleString()} label={`trends tested (${s.min_games}+ games each)`} />
          <Big value={s.raw_significant.toLocaleString()} label={`looked "significant", but luck alone would give about ${Math.round(s.n_tests * 0.05).toLocaleString()}`} />
          <Big value={String(s.bh_survivors)} label="survived the false-discovery correction" />
          <Big value={`${s.top_confirmed}/${s.top_n}`} label="top trends confirmed on new seasons" />
        </div>
        {s.excluded_word === "wind" ? (
          <p className="mt-4 text-sm leading-relaxed text-ink-2">
            <b className="text-ink">The takeaway:</b> {s.looks_amazing} trends "looked amazing" (55%+) in {s.discovery}.
            Leaving out wind trends, only {pct0(s.no_wind_looks_amazing_held / s.no_wind_looks_amazing)} stayed profitable
            afterward, the same as trends picked at random ({pct0(s.no_wind_baseline_test_profitable)}). Wind is the only
            thing in the data that carried forward, and it's measured during the game, so you can't fully bet it ahead
            of time.
          </p>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-ink-2">
            <b className="text-ink">The takeaway:</b> {s.looks_amazing} trends "looked amazing" (55%+) in {s.discovery}.
            Afterward, {pct0(s.looks_amazing_held / Math.max(s.looks_amazing, 1))} of them stayed profitable, compared
            with {pct0(s.baseline_test_profitable)} of trends picked at random. That's a small carryover, not an edge:
            {s.looks_amazing_avg_test_pct != null && (
              <> on average they won just {pct(s.looks_amazing_avg_test_pct)} afterward, below the 52.4% break-even.</>
            )}
            {config.sport === "nba" &&
              " Most of the survivors are copies of one small effect: betting against a team that won its last game by 1-5 (52.5% before, 52.6% after, barely above break-even)."}
          </p>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-bold">Held Up vs Fell Apart</h2>
        <p className="mt-1 text-sm text-ink-2">
          The top {s.top_n} trends from the scan, plus the flashiest "looks amazing" ones. Numbers show win % in{" "}
          {s.discovery} → {s.test}.
        </p>
        <div className="mt-3 flex rounded-xl bg-page p-1" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`min-h-9 flex-1 rounded-lg text-sm ${tab === t.key ? "bg-surface-2 font-semibold text-ink" : "text-muted"}`}
            >
              <span aria-hidden>{t.icon} </span>
              {t.label} ({count(t.key)})
            </button>
          ))}
        </div>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {list.map((t) => (
            <TrendRow key={`${t.market}-${t.name}-${t.side}`} t={t} config={config} />
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          "Held up" = still above 52.4% in {s.test}. Even these usually aren't proven: with
          thousands of trends tested, some keep winning by luck.
        </p>
      </Card>
    </div>
  );
}
