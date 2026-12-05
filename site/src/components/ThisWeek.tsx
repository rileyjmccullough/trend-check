// "This Week" (NFL) / "Today" (NBA) box in the Trend Builder: upcoming games
// that match the CURRENT trend, using the latest lines in the data.
import type { BaseRow } from "../lib/data";
import { selectBets, type BetFilters } from "../lib/filters";
import type { AnyConfig } from "../lib/sports";
import { betText, fmtKick, gameName, nextSlateRows, slateLabel } from "../lib/upcoming";
import { Card } from "./ui";

export function ThisWeek({ rows, f, config }: { rows: BaseRow[]; f: BetFilters; config: AnyConfig }) {
  const next = nextSlateRows(rows);
  // Ignore the season-range filter here: upcoming games are always the current season.
  const matches = next.length ? selectBets(next, f, { played: false, useSeasons: false }, config.match) : [];

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{config.upcomingLabel}</h2>
        {next.length > 0 && <span className="text-xs text-muted">{slateLabel(next[0])}</span>}
      </div>
      {next.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">No upcoming games have lines yet. Check back during the season.</p>
      ) : matches.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">No upcoming games match this trend.</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {matches.map((r) => (
            <li key={r.i} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{gameName(r)}</div>
                <div className="text-xs text-muted">{fmtKick(r)}</div>
              </div>
              <div className="shrink-0 rounded-lg bg-accent/15 px-2.5 py-1 text-sm font-semibold text-accent">
                {betText(r, f)}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">
        Lines are from the last data refresh, not live odds. Last-game filters only apply once that game is final.{" "}
        <a href={`#${config.base}/week`} className="text-accent hover:underline">
          See all of {config.upcomingLabel === "Today" ? "today's" : "this week's"} trend matches →
        </a>
      </p>
    </Card>
  );
}
