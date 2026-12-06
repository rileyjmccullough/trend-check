// This Week (NFL) / Today (NBA): upcoming games that match systems that made
// money in our tests. Each match shows the bet, how often the system has hit,
// what the system is in plain English, and where it came from.
import { useMemo } from "react";
import { Card } from "../components/ui";
import type { BaseRow, Dataset, ScannerData, Theory } from "../lib/data";
import { buildProfitableTrends, hasConflict, matchUpcoming, type Match, type Origin } from "../lib/profitableTrends";
import { eraLabels, type AnyConfig } from "../lib/sports";
import { fmtLine, pct } from "../lib/stats";
import { fmtKick, gameName, nextSlateRows, slateLabel } from "../lib/upcoming";

const BADGE: Record<string, { icon: string; cls: string }> = {
  "Real edge": { icon: "✓", cls: "bg-good/15 text-good ring-good/40" },
  Maybe: { icon: "?", cls: "bg-warn/15 text-warn ring-warn/40" },
  "Held up": { icon: "↗", cls: "bg-accent/15 text-accent ring-accent/40" },
};

const ORIGIN: Record<Origin, string> = {
  theory: "Popular theory",
  creative: "Creative theory",
  scanner: "Found by the Trend Scanner",
};

function Badge({ label }: { label: string }) {
  const b = BADGE[label];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${b.cls}`}>
      <span aria-hidden>{b.icon}</span>
      {label}
    </span>
  );
}

/** Hit rate as a bar, with a tick at break-even. */
function HitBar({ value, breakEven }: { value: number; breakEven: number }) {
  const lo = breakEven > 0.6 ? 0.6 : 0.4;
  const hi = breakEven > 0.6 ? 0.85 : 0.7;
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  const above = value > breakEven;
  return (
    <div className="mt-2" role="img" aria-label={`Hit rate ${pct(value)}; break-even ${pct(breakEven)}`}>
      <div className="relative h-2 rounded-full bg-white/10">
        <div className={`absolute inset-y-0 left-0 rounded-full ${above ? "bg-accent" : "bg-white/30"}`} style={{ width: x(value) }} />
        <div className="absolute -top-1 h-4 w-0.5 bg-ink-2" style={{ left: x(breakEven) }} />
      </div>
      <div className="tabular mt-1 flex justify-between text-[11px] text-muted">
        <span>{pct(lo, 0)}</span>
        <span>break-even {pct(breakEven)}</span>
        <span>{pct(hi, 0)}</span>
      </div>
    </div>
  );
}

function MatchRow({ m, eras, nTests }: { m: Match; eras: ReturnType<typeof eraLabels>; nTests: number }) {
  const t = m.trend;
  const wx = m.row as BaseRow & { wfc?: number; tmp?: number | null; wnd?: number | null };
  return (
    <li className="rounded-xl bg-surface-2 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-lg font-bold leading-tight text-ink">{m.bet}</div>
          <div className="mt-0.5 text-xs text-muted">
            {ORIGIN[t.origin]}
            {t.origin !== "scanner" && <> · {t.name}</>}
          </div>
        </div>
        <Badge label={t.label} />
      </div>

      {/* Hit rate: the headline number */}
      <div className="mt-3 flex items-end gap-3">
        <div className="text-3xl font-extrabold leading-none tracking-tight">{pct(t.testPct)}</div>
        <div className="tabular text-xs leading-snug text-ink-2">
          hit rate since {eras.firstTest}
          <br />
          {t.testRecord} ({t.testN} bets)
        </div>
      </div>
      <HitBar value={t.testPct} breakEven={t.breakEven} />
      <div className="tabular mt-1.5 text-xs text-muted">
        Before {eras.firstTest}: {pct(t.discPct)} ({t.discRecord}) · All seasons: {pct(t.allPct)} of {t.allN} bets
      </div>

      {/* The system, in plain English */}
      <p className="mt-3 text-sm leading-relaxed text-ink">
        <span className="font-semibold">The system: </span>
        {t.system}
      </p>

      {t.usesWeather && wx.wfc === 1 && (
        <p className="mt-2 rounded-lg bg-warn/10 px-2.5 py-1.5 text-xs text-warn">
          <span aria-hidden>⛅ </span>Uses this game's forecast: {wx.tmp}°F, wind {wx.wnd} mph. Forecasts can change, and
          the system was tested on measured weather.
        </p>
      )}

      <p className="mt-2 text-xs leading-relaxed text-muted">
        {t.origin === "scanner"
          ? `A computer tried ${nTests.toLocaleString()} filter combinations and this one kept winning after ${eras.lastDisc}. Searches that big always turn up lucky streaks, so treat it with extra doubt.`
          : t.label === "Real edge"
            ? `Stated before testing, and profitable both before and after ${eras.firstTest}.`
            : `Stated before testing. Promising, but not proven.`}{" "}
        <a href={t.link} className="font-semibold text-accent hover:underline">
          See the full record →
        </a>
      </p>
    </li>
  );
}

export function WeekPage({ config, data, theories, scanner }: {
  config: AnyConfig; data: Dataset<BaseRow>; theories: Theory[]; scanner: ScannerData;
}) {
  const eras = eraLabels(config, data.meta);
  const isToday = config.upcomingLabel === "Today";
  const nTests = scanner.summary.n_tests;

  const { trends, games } = useMemo(() => {
    const trends = buildProfitableTrends(config, theories, scanner, {
      first: data.meta.first_season, last: data.meta.last_season,
    });
    const slate = nextSlateRows(data.rows);
    const matches = matchUpcoming(config, slate, trends);
    // One entry per game, using the away team's row (or the first row at a
    // neutral site), sorted by start time.
    const seen = new Set<string>();
    const gameRows: BaseRow[] = [];
    for (const r of slate) {
      if (r.site === "H" || seen.has(r.id)) continue;
      seen.add(r.id);
      gameRows.push(r);
    }
    gameRows.sort((a, b) => (a.d + (a.k ?? "")).localeCompare(b.d + (b.k ?? "")));
    const games = gameRows.map((r) => ({ row: r, matches: matches.get(r.id) ?? [] }));
    return { trends, games };
  }, [config, data, theories, scanner]);

  const matched = games.filter((g) => g.matches.length > 0);
  const unmatched = games.filter((g) => g.matches.length === 0);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold">
          {config.label} · {isToday ? "Today's" : "This Week's"} Matches
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-2">
          Upcoming games that fit a betting system that made money in our tests.{" "}
          {games.length > 0 && (
            <>
              <b className="text-ink">{slateLabel(games[0].row)}:</b> {matched.length} of {games.length} games match.
            </>
          )}
        </p>
      </div>

      {/* How to read this */}
      <Card>
        <h2 className="text-sm font-semibold">How to read this</h2>
        <div className="mt-2 grid gap-3 text-sm text-ink-2 sm:grid-cols-2">
          <p>
            <b className="text-ink">Hit rate</b> is the share of bets the system won <i>after</i> it was found (since{" "}
            {eras.firstTest}), on seasons it never saw. At -110 you need <b className="text-ink">52.4%</b> to make money.
          </p>
          <ul className="grid gap-1.5">
            <li className="flex items-start gap-2"><Badge label="Real edge" /> <span>A stated theory that won before and after.</span></li>
            <li className="flex items-start gap-2"><Badge label="Maybe" /> <span>A stated theory that looks promising but isn't proven.</span></li>
            <li className="flex items-start gap-2"><Badge label="Held up" /> <span>Found by a computer search. Kept winning, but most likely luck.</span></li>
          </ul>
        </div>
      </Card>

      <div className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm leading-relaxed text-warn">
        <b>
          <span aria-hidden>⚠ </span>Read this first.
        </b>{" "}
        Past wins aren't proof. Out of {nTests.toLocaleString()} trends our scanner tested,{" "}
        <b>{scanner.summary.bh_survivors}</b> survive a check for luck. Treat these as conversation starters, not picks.
        {config.sport === "nfl"
          ? " Weather systems use forecasts for upcoming games. Referee systems can't match yet, because NFL crews aren't posted before kickoff."
          : " Referee systems match once crews are posted, usually the morning of the game."}
      </div>

      {games.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2">No upcoming games have lines yet. Check back during the season.</p>
        </Card>
      ) : matched.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2">None of these games match any of the {trends.length} profitable systems.</p>
        </Card>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {matched.map(({ row, matches }) => (
            <Card key={row.id}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">{gameName(row)}</h2>
                <span className="text-xs text-muted">{fmtKick(row)}</span>
              </div>
              <div className="tabular text-xs text-muted">
                {/* Show the home team's line (or the listed team's at a neutral site). */}
                Line: {row.site === "A" ? `${row.o} ${fmtLine(row.sp === null ? null : -row.sp)}` : `${row.t} ${fmtLine(row.sp)}`} · Total {row.tl}
                {" · "}
                {matches.length} system{matches.length > 1 ? "s" : ""}
              </div>
              {hasConflict(matches) && (
                <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-ink-2">
                  <span aria-hidden>⇄ </span>Systems disagree on this game, pointing to opposite sides. More reason to doubt both.
                </p>
              )}
              <ul className="mt-3 grid gap-2.5">
                {matches.map((m) => (
                  <MatchRow key={m.trend.key + m.bet} m={m} eras={eras} nTests={nTests} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {unmatched.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold text-ink-2">No matching systems</h2>
          <p className="mt-1 text-sm text-muted">{unmatched.map((g) => gameName(g.row)).join(" · ")}</p>
        </Card>
      )}

      <p className="text-xs text-muted">
        Checked {trends.length} systems. Lines are from the last data refresh, not live odds.
        {config.hasTeasers &&
          " Teaser legs need another leg to make a 2-team teaser, and most books now charge -130 or worse for these."}
      </p>
    </div>
  );
}
