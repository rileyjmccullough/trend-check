// This Week (NFL) / Today (NBA): upcoming games that match trends that made
// money in our tests.
import { useMemo } from "react";
import { Card } from "../components/ui";
import type { BaseRow, Dataset, ScannerData, Theory } from "../lib/data";
import { buildProfitableTrends, hasConflict, matchUpcoming, type Match } from "../lib/profitableTrends";
import { eraLabels, type AnyConfig } from "../lib/sports";
import { fmtLine, pct } from "../lib/stats";
import { fmtKick, gameName, nextSlateRows, slateLabel } from "../lib/upcoming";

const LABEL_STYLE: Record<string, string> = {
  "Real edge": "bg-good/15 text-good ring-good/40",
  Maybe: "bg-warn/15 text-warn ring-warn/40",
  "Held up": "bg-accent/15 text-accent ring-accent/40",
};
const LABEL_ICON: Record<string, string> = { "Real edge": "✓", Maybe: "?", "Held up": "↗" };

function MatchRow({ m, since }: { m: Match; since: string }) {
  const t = m.trend;
  return (
    <li className="rounded-xl bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="text-base font-bold text-ink">{m.bet}</div>
        <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${LABEL_STYLE[t.label]}`}>
          <span aria-hidden>{LABEL_ICON[t.label]}</span>
          {t.label}
        </span>
      </div>
      <div className="mt-1 text-sm text-ink-2">{t.name}</div>
      <div className="tabular mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>
          {pct(t.discPct)} → {pct(t.testPct)} since {since}
        </span>
        <span>({t.testRecord})</span>
        <a href={t.link} className="font-semibold text-accent hover:underline">
          See trend →
        </a>
      </div>
    </li>
  );
}

export function WeekPage({ config, data, theories, scanner }: {
  config: AnyConfig; data: Dataset<BaseRow>; theories: Theory[]; scanner: ScannerData;
}) {
  const eras = eraLabels(config, data.meta);
  const isToday = config.upcomingLabel === "Today";

  const { trends, games } = useMemo(() => {
    const trends = buildProfitableTrends(config, theories, scanner);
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
          Upcoming games that fit a trend that made money in our tests: the "real edge" and "maybe" popular theories,
          plus Trend Scanner trends that held up after {eras.lastDisc}.{" "}
          {games.length > 0 && (
            <>
              {slateLabel(games[0].row)}: {matched.length} of {games.length} games match.
            </>
          )}
        </p>
      </div>

      <div className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm leading-relaxed text-warn">
        <b>
          <span aria-hidden>⚠ </span>Read this first.
        </b>{" "}
        Making money in the past is not proof. Our scanner found <b>{scanner.summary.bh_survivors}</b> trends that
        survive a check for luck, and trends that "held up" can still be lucky. Treat these as conversation starters,
        not picks.
        {config.sport === "nfl" && " Wind trends can't match ahead of time, because weather is only recorded during the game."}
      </div>

      {games.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2">No upcoming games have lines yet. Check back during the season.</p>
        </Card>
      ) : matched.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-2">
            None of these games match any of the {trends.length} profitable trends.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {matched.map(({ row, matches }) => (
            <Card key={row.id}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">{gameName(row)}</h2>
                <span className="text-xs text-muted">{fmtKick(row)}</span>
              </div>
              <div className="tabular text-xs text-muted">
                {/* Show the home team's line (or the listed team's at a neutral site). */}
                Line: {row.site === "A" ? `${row.o} ${fmtLine(row.sp === null ? null : -row.sp)}` : `${row.t} ${fmtLine(row.sp)}`} · Total {row.tl}
              </div>
              {hasConflict(matches) && (
                <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-ink-2">
                  <span aria-hidden>⇄ </span>Trends disagree on this game, pointing to opposite sides. More reason to doubt both.
                </p>
              )}
              <ul className="mt-3 grid gap-2">
                {matches.map((m) => (
                  <MatchRow key={m.trend.key + m.bet} m={m} since={eras.firstTest} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {unmatched.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold text-ink-2">No matching trends</h2>
          <p className="mt-1 text-sm text-muted">{unmatched.map((g) => gameName(g.row)).join(" · ")}</p>
        </Card>
      )}

      <p className="text-xs text-muted">
        Checked {trends.length} trends. Lines are from the last data refresh, not live odds.
        {config.hasTeasers &&
          " Teaser legs need another leg to make a 2-team teaser, and most books now charge -130 or worse for these."}
      </p>
    </div>
  );
}
