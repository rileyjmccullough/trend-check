// Popular Theories: the 14 theories tested in Phase 2, ranked best to worst.
import { useEffect } from "react";
import { Card, VerdictBadge, type Verdict } from "../components/ui";
import type { EraStats, Meta, Theory } from "../lib/data";
import { eraLabels, theoryLink, type AnyConfig } from "../lib/sports";
import { fmtP, pct, record, signedPct } from "../lib/stats";

const VERDICT: Record<Theory["verdict"], Verdict> = { "real edge": "real", maybe: "maybe", noise: "noise" };

/** Small figure: the 95% range as a bar, the win % as a dot, break-even as a tick. */
function RangeBar({ s, breakEven }: { s: EraStats; breakEven: number }) {
  const lo = breakEven > 0.6 ? 0.6 : 0.4;
  const hi = breakEven > 0.6 ? 0.85 : 0.65;
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  return (
    <div>
      <div className="relative h-6" role="img" aria-label={`Win rate ${pct(s.win_pct)}, likely range ${pct(s.ci_low)} to ${pct(s.ci_high)}`}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
        <div
          className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-accent/35"
          style={{ left: x(s.ci_low), width: `calc(${x(s.ci_high)} - ${x(s.ci_low)})` }}
        />
        <div className="absolute top-0 h-6 w-0.5 bg-ink-2" style={{ left: x(breakEven) }} />
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent"
          style={{ left: x(s.win_pct) }}
        />
      </div>
      <div className="tabular flex justify-between text-[11px] text-muted">
        <span>{pct(lo, 0)}</span>
        <span>break-even {pct(breakEven)}</span>
        <span>{pct(hi, 0)}</span>
      </div>
    </div>
  );
}

function TheoryCard({ t, rank, eras, config, focused }: {
  t: Theory; rank: number; eras: { disc: string; test: string }; config: AnyConfig; focused: boolean;
}) {
  const o = t.overall;
  const canBuild = Boolean(config.theoryFilters[t.id]);
  const era = (label: string, s: EraStats) => (
    <div className="rounded-xl bg-surface-2 p-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="text-lg font-bold">{pct(s.win_pct)}</div>
      <div className="tabular text-xs text-ink-2">{record(s)}</div>
    </div>
  );
  return (
    <div id={`theory-${t.id}`} className={`scroll-mt-4 rounded-2xl ${focused ? "ring-2 ring-accent" : ""}`}>
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-muted">#{rank}</div>
          <h2 className="text-lg font-bold leading-tight">{t.name}</h2>
          <p className="mt-0.5 text-sm text-ink-2">{t.bet}</p>
        </div>
        <VerdictBadge verdict={VERDICT[t.verdict]} />
      </div>

      <div className="tabular mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span><span className="text-muted">Record </span>{record(o)}</span>
        <span><span className="text-muted">Win </span><b>{pct(o.win_pct)}</b></span>
        <span><span className="text-muted">ROI </span>{signedPct(o.roi)}</span>
        <span><span className="text-muted">p </span>{fmtP(o.p_value)}</span>
      </div>
      <div className="mt-2">
        <RangeBar s={o} breakEven={t.break_even} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {era(`Discovery ${eras.disc}`, t.discovery)}
        {era(`Test ${eras.test}`, t.test)}
      </div>
      {t.caveat && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm leading-relaxed text-ink-2">{t.caveat}</p>}
      {canBuild ? (
        <a href={theoryLink(config, t.id)} className="mt-3 inline-block text-sm font-semibold text-accent hover:underline">
          Open in Trend Builder →
        </a>
      ) : (
        <p className="mt-3 text-xs text-muted">Teasers can't be built in the Trend Builder.</p>
      )}
    </Card>
    </div>
  );
}

export function TheoriesPage({ config, meta, theories, focus }: {
  config: AnyConfig; meta: Meta; theories: Theory[]; focus: string | null;
}) {
  const eras = eraLabels(config, meta);
  // Links like #/theories?focus=wong_teasers scroll to (and highlight) one card.
  useEffect(() => {
    if (focus) document.getElementById(`theory-${focus}`)?.scrollIntoView({ block: "start" });
  }, [focus]);

  const summary = (list: Theory[]) => {
    const c = { real: 0, maybe: 0, noise: 0 };
    list.forEach((t) => c[VERDICT[t.verdict]]++);
    return `${c.real} real, ${c.maybe} maybe, ${c.noise} noise`;
  };
  const popular = theories.filter((t) => (t.group ?? "popular") === "popular");
  const creative = theories.filter((t) => t.group === "creative");

  const grid = (list: Theory[]) => (
    <div className="grid gap-4 md:grid-cols-2">
      {list.map((t, i) => (
        <TheoryCard key={t.id} t={t} rank={i + 1} eras={eras} config={config} focused={t.id === focus} />
      ))}
    </div>
  );

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold">{config.label} Theories</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-2">
          Every theory was tested on all games since {config.seasonLabel(meta.first_season)}: first on {eras.disc},
          then again on {eras.test}. A real edge has to win in both, and beat the 52.4% you need at -110.
        </p>
      </div>

      <h2 className="mt-2 text-xl font-bold">Popular theories</h2>
      <p className="-mt-2 text-sm text-ink-2">
        {popular.length} you hear all the time. Result: {summary(popular)}.
      </p>
      {grid(popular)}

      {creative.length > 0 && (
        <>
          <h2 className="mt-6 text-xl font-bold">Creative theories</h2>
          <p className="-mt-2 max-w-2xl text-sm text-ink-2">
            {creative.length} less obvious ideas:{" "}
            {config.sport === "nba"
              ? "crew chiefs, national TV, overtime fatigue, tanking and resting stars."
              : "referees, cold and heat, quarterback changes, new coaches, overtime, look-ahead spots and altitude."}
            Referee tendencies use only earlier seasons, so nothing peeks at the answer. Result: {summary(creative)}.
          </p>
          {grid(creative)}
        </>
      )}
    </div>
  );
}
