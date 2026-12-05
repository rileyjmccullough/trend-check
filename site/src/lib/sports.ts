// One config object per sport. Pages take a config instead of hard-coding the
// NFL, so the same builder, meter, chart, share card and pages work for both.
import type { ComponentType } from "react";
import { FilterPanel } from "../components/FilterPanel";
import { NbaFilterPanel } from "../components/NbaFilterPanel";
import type { BaseRow, NbaRow, Row, Sport } from "./data";
import {
  builderLink, DEFAULTS, describe, matchRow, scannerFilters, THEORY_FILTERS,
  type BetFilters, type Filters,
} from "./filters";
import {
  describeNba, matchNbaRow, NBA_DEFAULTS, NBA_NUMBER_KEYS, NBA_STARTER, NBA_THEORY_FILTERS,
  nbaBuilderLink, nbaScannerFilters, nbaSeason, type NbaFilters,
} from "./nbaFilters";

export interface PanelProps<F> {
  f: F;
  setF: (f: F) => void;
  firstSeason: number;
  lastSeason: number;
}

export interface SportConfig<R extends BaseRow = BaseRow, F extends BetFilters = BetFilters> {
  sport: Sport;
  label: string;
  base: "" | "/nba"; // route prefix: NFL pages live at #/..., NBA at #/nba/...
  defaults: F;
  starter: F; // what a link with no filters opens
  numberKeys: Set<string>;
  match: (r: R, f: F) => boolean;
  describe: (f: F, first: number, last: number) => { title: string; details: string[] };
  Panel: ComponentType<PanelProps<F>>;
  seasonLabel: (s: number) => string;
  note?: (f: F) => string | undefined; // warning shown on the meter + share card
  builderLink: (f: Partial<F>) => string;
  theoryFilters: Record<string, Partial<F>>;
  scannerFilters: (labels: string[], market: "ats" | "ou", side: string) => F;
  upcomingLabel: string; // "This Week" or "Today"
  hasTeasers: boolean; // Wong teasers are an NFL-only theory
}

const NFL_NUMBER_KEYS = new Set([
  "spMin", "spMax", "pmMin", "pmMax", "wind", "tempMin", "tempMax",
  "from", "to", "wkMin", "wkMax", "tlMin", "tlMax",
]);

export const NFL: SportConfig<Row, Filters> = {
  sport: "nfl",
  label: "NFL",
  base: "",
  defaults: DEFAULTS,
  starter: { ...DEFAULTS, site: "H", role: "dog" },
  numberKeys: NFL_NUMBER_KEYS,
  match: matchRow,
  describe,
  Panel: FilterPanel,
  seasonLabel: String,
  note: (f) =>
    f.wind !== null || f.tempMin !== null || f.tempMax !== null
      ? "Weather is measured during the game. Before kickoff you only have a forecast, so real results would be worse than this."
      : undefined,
  builderLink,
  theoryFilters: THEORY_FILTERS,
  scannerFilters,
  upcomingLabel: "This Week",
  hasTeasers: true,
};

export const NBA: SportConfig<NbaRow, NbaFilters> = {
  sport: "nba",
  label: "NBA",
  base: "/nba",
  defaults: NBA_DEFAULTS,
  starter: NBA_STARTER,
  numberKeys: NBA_NUMBER_KEYS,
  match: matchNbaRow,
  describe: describeNba,
  Panel: NbaFilterPanel,
  seasonLabel: nbaSeason,
  builderLink: nbaBuilderLink,
  theoryFilters: NBA_THEORY_FILTERS,
  scannerFilters: nbaScannerFilters,
  upcomingLabel: "Today",
  hasTeasers: false,
};

/** Any sport's config (pages that work for both sports take this). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyConfig = SportConfig<any, any>;

/** Labels for the discovery and test eras, e.g. "1999–2015" / "2016–2026" or "2012-13 to 2018-19". */
export function eraLabels(config: AnyConfig, meta: { first_season: number; last_season: number; discovery_last_season: number }) {
  const L = config.seasonLabel;
  const split = meta.discovery_last_season;
  const join = (a: number, b: number) => (config.sport === "nba" ? `${L(a)} to ${L(b)}` : `${L(a)}–${L(b)}`);
  return {
    disc: join(meta.first_season, split),
    test: join(split + 1, meta.last_season),
    lastDisc: L(split),
    firstTest: L(split + 1),
  };
}

/** Link for a theory: the builder, or (for teasers) its card on the Theories page. */
export function theoryLink(config: AnyConfig, id: string): string {
  const f = config.theoryFilters[id];
  return f ? config.builderLink(f) : `#${config.base}/theories?focus=${id}`;
}
