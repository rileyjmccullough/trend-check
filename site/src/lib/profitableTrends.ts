// Finds upcoming games that match trends that made money in our tests:
//   - popular & creative theories rated "real edge" or "maybe"
//   - Wong teaser legs (NFL only: a "maybe" theory with its own special rule)
//   - Trend Scanner trends that "held up" on the test seasons
import type { BaseRow, ScannerData, Theory } from "./data";
import { selectBets, type BetFilters } from "./filters";
import { theoryLink, type AnyConfig } from "./sports";
import { fmtLine } from "./stats";
import { betText } from "./upcoming";

export type Origin = "theory" | "creative" | "scanner";

export interface ProfitableTrend {
  key: string;
  name: string; // short name, e.g. "Wong teasers"
  system: string; // the system in one plain-English sentence
  origin: Origin;
  label: string; // "Real edge", "Maybe", "Held up"
  discPct: number; // win % in the discovery seasons
  discRecord: string;
  testPct: number; // win % in the test seasons (the "since" number)
  testRecord: string;
  testN: number;
  allPct: number; // all seasons combined
  allN: number;
  breakEven: number; // 52.4% normally; 73.9% per leg for teasers
  usesWeather: boolean;
  market: "ats" | "ou" | "teaser";
  filters: BetFilters | null; // null for Wong teasers
  link: string; // where "See trend" goes
}

export interface Match {
  trend: ProfitableTrend;
  row: BaseRow; // the team-row that matched (for weather etc.)
  bet: string; // what to bet, e.g. "NE +8.5"
  side: string; // which team / over / under, to spot conflicts
}

type Rec = { w: number; l: number; p: number; win_pct: number };
const rec = (s: { w: number; l: number; p: number }) => `${s.w}-${s.l}-${s.p}`;
const combine = (a: Rec, b: Rec) => {
  const w = a.w + b.w;
  const l = a.l + b.l;
  return { pct: w + l ? w / (w + l) : NaN, n: w + l };
};

/** Plain-English sentence for a filter set, built from the sport's description. */
function systemSentence(config: AnyConfig, f: BetFilters, meta: { first: number; last: number }): string {
  const d = config.describe(f, meta.first, meta.last);
  // Drop the season range and market tags; they're the same for every system.
  const details = d.details.filter((x) => !/[0-9]{4}/.test(x) && x !== "against the spread" && x !== "over/under");
  const title = d.title.replace("all teams", "teams");
  return details.length ? `${title} when: ${details.join(", ")}.` : `${title}.`;
}

const usesWeather = (f: BetFilters | null) => {
  const w = f as unknown as { wind?: number | null; tempMin?: number | null; tempMax?: number | null } | null;
  return Boolean(w && (w.wind != null || w.tempMin != null || w.tempMax != null));
};

export function buildProfitableTrends(
  config: AnyConfig,
  theories: Theory[],
  scanner: ScannerData,
  meta: { first: number; last: number },
): ProfitableTrend[] {
  const list: ProfitableTrend[] = [];
  for (const t of theories) {
    if (t.verdict === "noise") continue;
    const partial = config.theoryFilters[t.id];
    const isTeaser = t.id === "wong_teasers" && config.hasTeasers;
    if (!partial && !isTeaser) continue;
    const filters = partial ? { ...config.defaults, ...partial } : null;
    const all = combine(t.discovery, t.test);
    list.push({
      key: `theory-${t.id}`, name: t.name, origin: t.group === "creative" ? "creative" : "theory",
      system: isTeaser
        ? "Tease favorites of -7.5 to -8.5 down to about -2, and underdogs of +1.5 to +2.5 up to about +8 (6-point, 2-team teaser)."
        : `${t.bet}.`,
      label: t.verdict === "real edge" ? "Real edge" : "Maybe",
      discPct: t.discovery.win_pct, discRecord: rec(t.discovery),
      testPct: t.test.win_pct, testRecord: rec(t.test), testN: t.test.w + t.test.l,
      allPct: all.pct, allN: all.n, breakEven: t.break_even,
      usesWeather: usesWeather(filters), market: t.market, filters,
      link: theoryLink(config, t.id),
    });
  }
  for (const s of scanner.leaderboard) {
    if (s.outcome !== "held up") continue;
    const f = config.scannerFilters(s.filters, s.market, s.side);
    const all = combine(s.discovery, s.test);
    list.push({
      key: `scan-${s.market}-${s.name}-${s.side}`,
      name: "Scanner trend",
      system: systemSentence(config, f, meta),
      origin: "scanner", label: "Held up",
      discPct: s.discovery.win_pct, discRecord: rec(s.discovery),
      testPct: s.test.win_pct, testRecord: rec(s.test), testN: s.test.w + s.test.l,
      allPct: all.pct, allN: all.n, breakEven: 110 / 210,
      usesWeather: usesWeather(f), market: s.market, filters: f, link: config.builderLink(f),
    });
  }
  return list;
}

/** Wong teaser legs: favorites -7.5 to -8.5 and underdogs +1.5 to +2.5, teased 6 points. */
function isWongLeg(r: BaseRow): boolean {
  return r.sp !== null && ((r.sp >= -8.5 && r.sp <= -7.5) || (r.sp >= 1.5 && r.sp <= 2.5));
}

/** For each upcoming game id, every profitable trend it matches (best hit rate first). */
export function matchUpcoming(config: AnyConfig, slateRows: BaseRow[], trends: ProfitableTrend[]): Map<string, Match[]> {
  const byGame = new Map<string, Match[]>();
  const add = (gameId: string, m: Match) => byGame.set(gameId, [...(byGame.get(gameId) ?? []), m]);

  for (const trend of trends) {
    if (trend.market === "teaser") {
      for (const r of slateRows.filter(isWongLeg)) {
        add(r.id, { trend, row: r, bet: `Teaser: ${r.t} ${fmtLine(r.sp)} → ${fmtLine((r.sp ?? 0) + 6)}`, side: `teaser-${r.t}` });
      }
      continue;
    }
    const f = trend.filters!;
    for (const r of selectBets(slateRows, f, { played: false, useSeasons: false }, config.match)) {
      const side = f.mode === "ou" ? (f.side === "under" ? "under" : "over") : f.side === "on" ? r.t : r.o;
      add(r.id, { trend, row: r, bet: betText(r, f), side });
    }
  }
  // Stated theories before scanner finds; then by hit rate since the split.
  const rank = { theory: 0, creative: 1, scanner: 2 };
  for (const list of byGame.values()) {
    list.sort((a, b) => rank[a.trend.origin] - rank[b.trend.origin] || b.trend.testPct - a.trend.testPct);
  }
  return byGame;
}

/** True if two matches on one game bet opposite sides of the same market. */
export function hasConflict(matches: Match[]): boolean {
  const ats = new Set(matches.filter((m) => m.trend.market === "ats").map((m) => m.side));
  const ou = new Set(matches.filter((m) => m.trend.market === "ou").map((m) => m.side));
  return ats.size > 1 || ou.size > 1;
}
