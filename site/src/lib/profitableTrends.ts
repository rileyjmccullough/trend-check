// Finds upcoming games that match trends that made money in our tests:
//   - popular theories rated "real edge" or "maybe"
//   - Wong teaser legs (NFL only: a "maybe" theory with its own special rule)
//   - Trend Scanner trends that "held up" on the test seasons
import type { BaseRow, ScannerData, Theory } from "./data";
import { selectBets, type BetFilters } from "./filters";
import { theoryLink, type AnyConfig } from "./sports";
import { fmtLine } from "./stats";
import { betText } from "./upcoming";

export interface ProfitableTrend {
  key: string;
  name: string;
  source: "theory" | "scanner";
  label: string; // "Real edge", "Maybe", "Held up"
  discPct: number; // win % in the discovery seasons
  testPct: number; // win % in the test seasons
  testRecord: string;
  market: "ats" | "ou" | "teaser";
  filters: BetFilters | null; // null for Wong teasers
  link: string; // where "See trend" goes
}

export interface Match {
  trend: ProfitableTrend;
  bet: string; // what to bet, e.g. "NE +8.5"
  side: string; // which team / over / under, to spot conflicts
}

const rec = (s: { w: number; l: number; p: number }) => `${s.w}-${s.l}-${s.p}`;

export function buildProfitableTrends(config: AnyConfig, theories: Theory[], scanner: ScannerData): ProfitableTrend[] {
  const list: ProfitableTrend[] = [];
  for (const t of theories) {
    if (t.verdict === "noise") continue;
    const partial = config.theoryFilters[t.id];
    const isTeaser = t.id === "wong_teasers" && config.hasTeasers;
    if (!partial && !isTeaser) continue;
    list.push({
      key: `theory-${t.id}`, name: t.name, source: "theory",
      label: t.verdict === "real edge" ? "Real edge" : "Maybe",
      discPct: t.discovery.win_pct, testPct: t.test.win_pct, testRecord: rec(t.test),
      market: t.market, filters: partial ? { ...config.defaults, ...partial } : null,
      link: theoryLink(config, t.id),
    });
  }
  for (const s of scanner.leaderboard) {
    if (s.outcome !== "held up") continue;
    const f = config.scannerFilters(s.filters, s.market, s.side);
    list.push({
      key: `scan-${s.market}-${s.name}-${s.side}`,
      // e.g. "Bet on: away + division game + weeks 5-12" or "Under: playoffs"
      name: `${s.side[0].toUpperCase()}${s.side.slice(1)}: ${s.filters.join(" + ")}`,
      source: "scanner", label: "Held up",
      discPct: s.discovery.win_pct, testPct: s.test.win_pct, testRecord: rec(s.test),
      market: s.market, filters: f, link: config.builderLink(f),
    });
  }
  return list;
}

/** Wong teaser legs: favorites -7.5 to -8.5 and underdogs +1.5 to +2.5, teased 6 points. */
function isWongLeg(r: BaseRow): boolean {
  return r.sp !== null && ((r.sp >= -8.5 && r.sp <= -7.5) || (r.sp >= 1.5 && r.sp <= 2.5));
}

/** For each upcoming game id, every profitable trend it matches. */
export function matchUpcoming(config: AnyConfig, slateRows: BaseRow[], trends: ProfitableTrend[]): Map<string, Match[]> {
  const byGame = new Map<string, Match[]>();
  const add = (gameId: string, m: Match) => byGame.set(gameId, [...(byGame.get(gameId) ?? []), m]);

  for (const trend of trends) {
    if (trend.market === "teaser") {
      for (const r of slateRows.filter(isWongLeg)) {
        add(r.id, { trend, bet: `Teaser: ${r.t} ${fmtLine(r.sp)} → ${fmtLine((r.sp ?? 0) + 6)}`, side: `teaser-${r.t}` });
      }
      continue;
    }
    const f = trend.filters!;
    for (const r of selectBets(slateRows, f, { played: false, useSeasons: false }, config.match)) {
      const side = f.mode === "ou" ? (f.side === "under" ? "under" : "over") : f.side === "on" ? r.t : r.o;
      add(r.id, { trend, bet: betText(r, f), side });
    }
  }
  return byGame;
}

/** True if two matches on one game bet opposite sides of the same market. */
export function hasConflict(matches: Match[]): boolean {
  const ats = new Set(matches.filter((m) => m.trend.market === "ats").map((m) => m.side));
  const ou = new Set(matches.filter((m) => m.trend.market === "ou").map((m) => m.side));
  return ats.size > 1 || ou.size > 1;
}
