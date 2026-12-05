// Trend Builder: filters on the left (top on phones), results on the right.
// Works for any sport: `config` supplies that sport's filters and labels.
import { useEffect, useMemo, useState } from "react";
import { GameTable } from "../components/GameTable";
import { RealOrLuckMeter } from "../components/RealOrLuckMeter";
import { SeasonChart, type SeasonPoint } from "../components/SeasonChart";
import { ShareButton } from "../components/ShareCard";
import { ThisWeek } from "../components/ThisWeek";
import { Card, Stat } from "../components/ui";
import type { BaseRow, Dataset } from "../lib/data";
import { betResult, filtersToParams, paramsToFilters, selectBets, type BetFilters } from "../lib/filters";
import { realOrLuck } from "../lib/realOrLuck";
import { replaceQuery } from "../lib/route";
import { eraLabels, type AnyConfig } from "../lib/sports";
import { BREAK_EVEN, fmtP, pct, record, signedPct, summarize } from "../lib/stats";

export function BuilderPage({ config, data, params }: { config: AnyConfig; data: Dataset<BaseRow>; params: URLSearchParams }) {
  const query = params.toString();
  // A link with no filters opens the sport's starter trend.
  const fromQuery = (q: string): BetFilters =>
    q ? paramsToFilters(new URLSearchParams(q), config.defaults, config.numberKeys) : config.starter;
  const [f, setFState] = useState<BetFilters>(() => fromQuery(query));

  // If the URL or sport changes (e.g. a link from the Theories page), load its filters.
  useEffect(() => {
    setFState(fromQuery(query));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, config.sport]);

  // Every filter change is saved in the URL, so the address bar is always a shareable link.
  const setF = (next: BetFilters) => {
    setFState(next);
    replaceQuery(filtersToParams(next, config.defaults), config.base || "/");
  };

  const { meta, rows } = data;
  const split = meta.discovery_last_season;
  const eras = eraLabels(config, meta);
  const [copied, setCopied] = useState(false);

  const r = useMemo(() => {
    const bets = selectBets(rows, f, { played: true, useSeasons: true }, config.match);
    const res = bets.map((b) => betResult(b, f));
    const all = summarize(res);
    const disc = summarize(bets.filter((b) => b.s <= split).map((b) => betResult(b, f)));
    const test = summarize(bets.filter((b) => b.s > split).map((b) => betResult(b, f)));

    const bySeason = new Map<number, SeasonPoint>();
    bets.forEach((b, idx) => {
      const p = bySeason.get(b.s) ?? { season: b.s, w: 0, l: 0, p: 0, diff: 0 };
      if (res[idx] === 1) p.w++;
      else if (res[idx] === -1) p.l++;
      else p.p++;
      bySeason.set(b.s, p);
    });
    const seasons = [...bySeason.values()]
      .sort((a, b) => a.season - b.season)
      .map((p) => ({ ...p, diff: p.w + p.l ? (p.w / (p.w + p.l) - 0.5) * 100 : 0 }));

    return { bets, all, disc, test, seasons, verdict: realOrLuck(all, disc, test, eras.lastDisc, eras.firstTest) };
  }, [rows, f, split, config, eras.lastDisc, eras.firstTest]);

  const desc = config.describe(f, meta.first_season, meta.last_season);
  const { all } = r;
  const note = config.note?.(f);
  const Panel = config.Panel;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt("Copy this link:", window.location.href);
    }
  }

  return (
    <div className="lg:grid lg:grid-cols-[360px_1fr] lg:items-start lg:gap-6">
      <aside className="mb-4 lg:sticky lg:top-4 lg:mb-0 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <Card>
          <div className="mb-1 flex items-center justify-between">
            <h1 className="text-lg font-bold">
              Build {config.label === "NBA" ? "an" : "a"} {config.label} trend
            </h1>
            <button type="button" onClick={() => setF(config.defaults)} className="text-sm text-accent hover:underline">
              Reset
            </button>
          </div>
          <Panel f={f} setF={setF} firstSeason={meta.first_season} lastSeason={meta.last_season} />
        </Card>
      </aside>

      <div id="results" className="grid gap-4">
        <Card>
          <h2 className="text-xl font-bold leading-tight">{desc.title}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {desc.details.map((d) => (
              <span key={d} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-ink-2">
                {d}
              </span>
            ))}
          </div>

          {all.n < 100 && (
            <div className="mt-3 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
              <span aria-hidden>⚠ </span>
              {all.n === 0
                ? f.mode === "ats"
                  ? "No bets. Either nothing matches, or both teams in every game match (betting both sides isn't a trend). Add a filter that picks one side, like Home/Road or Favorite/Underdog."
                  : "No games match these filters. Try loosening them."
                : `Only ${all.n} games. Under 100 is too small to tell a real edge from luck.`}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat
              label="Record (W-L-P)"
              value={<span className={`tabular whitespace-nowrap ${record(all).length > 9 ? "text-xl" : ""}`}>{record(all)}</span>}
              sub={`${all.n} graded bets`}
            />
            <Stat label="Win %" value={pct(all.winPct)} sub={`Need ${pct(BREAK_EVEN)} to profit`} />
            <Stat
              label="ROI at -110"
              value={<span className={all.roi > 0 ? "text-good" : ""}>{signedPct(all.roi)}</span>}
              sub="per $ risked"
            />
            <Stat label="95% range" value={<span className="text-xl">{pct(all.ciLow, 0)}–{pct(all.ciHigh, 0)}</span>} sub={`p-value ${fmtP(all.pValue)}`} />
          </div>
          <div className="mt-4 flex gap-2">
            <ShareButton
              title={desc.title} details={desc.details} all={all} disc={r.disc} test={r.test} verdict={r.verdict}
              seasons={r.seasons} discLabel={eras.disc} testLabel={eras.test} sport={config.label} note={note}
            />
            <button
              type="button" onClick={copyLink}
              className="flex-1 rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-white/10"
            >
              {copied ? "✓ Link copied" : "Copy link"}
            </button>
          </div>
        </Card>

        <RealOrLuckMeter verdict={r.verdict} disc={r.disc} test={r.test} discLabel={eras.disc} testLabel={eras.test} note={note} />

        <Card>
          <h2 className="mb-3 text-lg font-bold">Win % by season</h2>
          {r.seasons.length ? (
            <SeasonChart data={r.seasons} fmtSeason={config.seasonLabel} />
          ) : (
            <p className="text-sm text-ink-2">No games.</p>
          )}
        </Card>

        <ThisWeek rows={rows} f={f} config={config} />

        <Card>
          <h2 className="mb-2 text-lg font-bold">Every matching game</h2>
          <GameTable key={filtersToParams(f, config.defaults).toString()} games={r.bets} f={f} />
        </Card>
      </div>

      {/* Phones: a sticky bar so you can see the result while changing filters. */}
      <a
        href="#results"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("results")?.scrollIntoView({ behavior: "smooth" });
        }}
        className="fixed inset-x-3 bottom-3 z-10 flex items-center justify-between rounded-2xl border border-white/10 bg-surface-2/95 px-4 py-3 shadow-2xl backdrop-blur lg:hidden"
      >
        <span className="tabular text-sm">
          <b>{record(all)}</b> <span className="text-ink-2">· {pct(all.winPct)} · {r.verdict.label}</span>
        </span>
        <span className="text-sm font-semibold text-accent">Results ↓</span>
      </a>
    </div>
  );
}
