// Loads the JSON files made by the Python pipeline and turns the compact
// column format into an easy-to-use list of rows. Works for NFL and NBA.

export type Sport = "nfl" | "nba";

/** Fields every sport has: one team in one game (every game has two rows). */
export interface BaseRow {
  id: string; // game id
  s: number; // season (NBA: the year the season ENDS, so 2019 = 2018-19)
  gt: string; // game type: NFL REG/WC/DIV/CON/SB, NBA REG/POST/PLAYIN
  d: string; // date (YYYY-MM-DD)
  wd: string; // weekday
  k: string | null; // start time, Eastern (HH:MM)
  t: string; // team
  o: string; // opponent
  site: "H" | "A" | "N"; // home / away / neutral
  pf: number | null; // points for (null = not played yet)
  pa: number | null; // points against
  sp: number | null; // this team's spread (negative = favorite)
  tl: number | null; // total line
  ats: number | null; // 1 cover, -1 no cover, 0 push
  ou: number | null; // 1 over, -1 under, 0 push
  r: number | null; // rest days
  or: number | null; // opponent rest days
  div: number; // 1 = division game
  tz: string; // team's home time zone: ET CT MT PT
  tzs: number | null; // hours the team's body clock is behind game time
  pm: number | null; // last game's margin (same season)
  pwl: number | null; // last game: 1 win, -1 loss, 0 tie
  pats: number | null; // last game ATS: 1 cover, -1 no cover, 0 push
  stk: number | null; // ATS streak entering the game (+3 = covered 3 straight)
  met: number; // times already played this opponent this season
  pmm: number | null; // margin in the last meeting with this opponent
  // Added in the browser:
  i: number; // row number
  mirror: number; // row number of the opponent's row in the same game
  played: boolean;
}

/** NFL row. */
export interface Row extends BaseRow {
  w: number; // week
  bye: number; // 1 = off a bye
  pt: number; // 1 = primetime (night game)
  roof: string | null;
  tmp: number | null; // temperature F
  wnd: number | null; // wind mph
  ks: string | null; // kickoff slot: early / late / night
  // creative features
  rof: number | null; // referee's over rate in earlier seasons (null = under 50 games)
  surf: string | null; // "grass" or "turf"
  qbc: number; // 1 = starting QB differs from last game
  oqbc: number | null; // same, opponent
  nc: number; // 1 = first-year head coach
  pot: number; // 1 = last game went to overtime
  wp: number | null; // win % entering the game
  gb: number; // games played before this one (this season)
  nd: number; // 1 = next game is a division game
  np: number; // 1 = next game is a night game
  clim: "dome" | "warm" | "cold";
  alt: number; // 1 = road game at Denver
  otz: string | null; // opponent's home time zone
  wfc: number; // 1 = temp/wind are a FORECAST (upcoming game), not measured
}

/** NBA row. NBA `r` (rest) counts days off: 0 = back-to-back. */
export interface NbaRow extends BaseRow {
  b2b: number; // 1 = second night of a back-to-back
  ob2b: number; // 1 = opponent on a back-to-back
  t34: number; // 1 = 3rd game in 4 nights
  conf: number; // 1 = same-conference game
  alt: number; // 1 = road game at Denver or Utah
  rtg: number; // straight road games ending with this one (0 = home)
  hat: number; // 1 = first home game after 4+ road games
  gn: number; // team's Nth game of the season
  sus: number | null; // win/loss streak entering the game
  sg: number | null; // playoff series game number
  // creative features
  ntv: number; // 1 = national TV game
  pot: number; // 1 = last game went to overtime
  wp: number | null; // win % entering the game
  gl: number | null; // regular-season games left after this one (finished seasons only)
  rof: number | null; // crew chief's over rate in earlier seasons (null = under 100 games)
  rsr: number | null; // crew chief's cover rate for this side (home/road) in earlier seasons
}

export interface Meta {
  sport?: Sport;
  generated: string;
  source: string;
  first_season: number;
  last_season: number;
  discovery_last_season: number;
  last_played_date: string;
  rows: number;
}

export interface Dataset<R extends BaseRow = BaseRow> {
  meta: Meta;
  rows: R[];
}

export interface EraStats {
  w: number;
  l: number;
  p: number;
  n?: number;
  win_pct: number;
  roi: number;
  ci_low: number;
  ci_high: number;
  p_value: number;
}

export interface Theory {
  id: string;
  name: string;
  market: "ats" | "ou" | "teaser";
  side: string;
  bet: string;
  overall: EraStats;
  discovery: EraStats;
  test: EraStats;
  verdict: "real edge" | "maybe" | "noise";
  break_even: number;
  by_season: { season: number; w: number; l: number; p: number }[];
  caveat: string | null;
  group?: "popular" | "creative";
}

export interface ScannerTrend {
  name: string;
  filters: string[];
  market: "ats" | "ou";
  side: "bet on" | "bet against" | "over" | "under";
  discovery: EraStats;
  test: EraStats;
  bh_survivor_discovery: boolean;
  outcome: "held up" | "faded" | "fell apart";
}

export interface ScannerData {
  summary: {
    n_tests: number;
    raw_significant: number;
    bh_survivors: number;
    looks_amazing: number;
    looks_amazing_held: number;
    looks_amazing_avg_test_pct?: number | null; // their average win % in the test seasons
    baseline_test_profitable: number;
    no_wind_looks_amazing: number;
    no_wind_looks_amazing_held: number;
    no_wind_baseline_test_profitable: number;
    excluded_word?: string | null; // "wind" for the NFL; none for the NBA
    top_n: number;
    top_confirmed: number;
    min_games: number;
    discovery: string;
    test: string;
  };
  top: ScannerTrend[];
  leaderboard: ScannerTrend[];
  bh_survivors: ScannerTrend[];
}

/** NFL files live in data/, NBA files in data/nba/. */
const folder = (sport: Sport) => (sport === "nba" ? "data/nba/" : "data/");

async function fetchJson<T>(sport: Sport, file: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}${folder(sport)}${file}`);
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`);
  return (await res.json()) as T;
}

export async function loadDataset<R extends BaseRow>(sport: Sport): Promise<Dataset<R>> {
  const json = await fetchJson<{ meta: Meta; cols: Record<string, unknown[]> }>(sport, "trend_data.json");
  const keys = Object.keys(json.cols);
  const n = json.meta.rows;

  // Turn {season: [...], week: [...]} into [{season, week}, ...]
  const rows = new Array<R>(n);
  for (let i = 0; i < n; i++) {
    const r: Record<string, unknown> = { i };
    for (const k of keys) r[k] = json.cols[k][i];
    r.played = r.pf !== null && r.pf !== undefined;
    rows[i] = r as unknown as R;
  }

  // Link each row to its opponent's row in the same game.
  const firstRowOfGame = new Map<string, number>();
  for (const r of rows) {
    const j = firstRowOfGame.get(r.id);
    if (j === undefined) firstRowOfGame.set(r.id, r.i);
    else {
      r.mirror = j;
      rows[j].mirror = r.i;
    }
  }
  return { meta: json.meta, rows };
}

export const loadTheories = (sport: Sport) =>
  fetchJson<{ discovery_last_season: number; theories: Theory[] }>(sport, "theories.json");
export const loadScanner = (sport: Sport) => fetchJson<ScannerData>(sport, "scanner.json");
