// NBA Trend Builder filters: defaults, matching, descriptions and links.
// Mirrors pipeline/nba/analyze_nba.py so the site and the reports agree.
import type { NbaRow } from "./data";
import { filtersToParams, type BetFilters } from "./filters";

type Tri = "any" | "yes" | "no";

export interface NbaFilters extends BetFilters {
  site: "any" | "H" | "A";
  role: "any" | "fav" | "dog";
  spMin: number | null; // spread size (points)
  spMax: number | null;
  last: "any" | "W" | "L"; // last game, straight up
  pmMin: number | null; // last game's margin
  pmMax: number | null;
  lastAts: "any" | "cover" | "miss";
  streak: "any" | "c2" | "c3" | "c4" | "f2" | "f3" | "f4"; // ATS streak
  suStreak: "any" | "w3" | "l3"; // win / loss streak
  b2b: Tri; // second night of a back-to-back
  oppB2b: Tri; // opponent on a back-to-back
  t34: Tri; // 3rd game in 4 nights
  restMin: number | null; // days off before this game
  restAdv: "any" | "p2" | "p1" | "even" | "m1" | "m2";
  div: Tri;
  conf: "any" | "conf" | "nonconf";
  alt: Tri; // road game at Denver / Utah
  roadTripMin: number | null; // Nth+ straight road game
  hat: Tri; // first home game after 4+ road games
  tz: "any" | "ET" | "CT" | "MT" | "PT";
  travel: "any" | "b2" | "b3" | "a2";
  gt: "all" | "reg" | "post" | "playin";
  seriesMin: number | null; // playoff series game number
  gnMin: number | null; // team's game # of the season
  gnMax: number | null;
  wd: "any" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
  tip: "any" | "matinee" | "late";
  tlMin: number | null;
  tlMax: number | null;
  rematch: "any" | "rematch" | "lost" | "won";
  // creative
  ref: "any" | "over" | "under"; // crew chief's earlier-season over rate >= 55% / <= 45%
  refSide: Tri; // crew chief's earlier-season cover rate for this side >= 55%
  ntv: Tri; // national TV game
  prevOt: Tri; // last game went to overtime
  record: "any" | "winning" | "losing" | "good" | "bad"; // good = .600+, bad = under .350
  gamesLeftMax: number | null; // regular-season games left after this one (<= n)
}

export const NBA_DEFAULTS: NbaFilters = {
  mode: "ats", side: "on", from: null, to: null,
  site: "any", role: "any", spMin: null, spMax: null,
  last: "any", pmMin: null, pmMax: null, lastAts: "any", streak: "any", suStreak: "any",
  b2b: "any", oppB2b: "any", t34: "any", restMin: null, restAdv: "any",
  div: "any", conf: "any", alt: "any", roadTripMin: null, hat: "any", tz: "any", travel: "any",
  gt: "all", seriesMin: null, gnMin: null, gnMax: null, wd: "any", tip: "any",
  tlMin: null, tlMax: null, rematch: "any",
  ref: "any", refSide: "any", ntv: "any", prevOt: "any", record: "any", gamesLeftMax: null,
};

/** First-visit trend: road teams on the second night of a back-to-back. */
export const NBA_STARTER: NbaFilters = { ...NBA_DEFAULTS, site: "A", b2b: "yes", side: "against" };

export const NBA_NUMBER_KEYS = new Set<string>([
  "from", "to", "spMin", "spMax", "pmMin", "pmMax", "restMin", "roadTripMin",
  "seriesMin", "gnMin", "gnMax", "tlMin", "tlMax", "gamesLeftMax",
]);

/** NBA seasons are labeled by the year they end: 2019 -> "2018-19". */
export const nbaSeason = (s: number) => `${s - 1}-${String(s).slice(2)}`;

const triOk = (want: Tri, has: boolean) => want === "any" || (want === "yes") === has;
const atLeast = (v: number | null, min: number | null) => min === null || (v !== null && v >= min);
const atMost = (v: number | null, max: number | null) => max === null || (v !== null && v <= max);

export function matchNbaRow(r: NbaRow, f: NbaFilters): boolean {
  if (r.sp === null) return false; // no line = can't grade
  if (f.site !== "any" && r.site !== f.site) return false;
  if (f.role === "fav" && !(r.sp < 0)) return false;
  if (f.role === "dog" && !(r.sp > 0)) return false;
  const size = Math.abs(r.sp);
  if (!atLeast(size, f.spMin) || !atMost(size, f.spMax)) return false;

  if (f.last === "W" && r.pwl !== 1) return false;
  if (f.last === "L" && r.pwl !== -1) return false;
  if (!atLeast(r.pm, f.pmMin) || !atMost(r.pm, f.pmMax)) return false;
  if (f.lastAts === "cover" && r.pats !== 1) return false;
  if (f.lastAts === "miss" && r.pats !== -1) return false;
  if (f.streak !== "any") {
    if (r.stk === null) return false;
    const n = Number(f.streak.slice(1));
    if (f.streak[0] === "c" ? r.stk < n : r.stk > -n) return false;
  }
  if (f.suStreak !== "any") {
    if (r.sus === null) return false;
    if (f.suStreak === "w3" ? r.sus < 3 : r.sus > -3) return false;
  }

  if (!triOk(f.b2b, r.b2b === 1)) return false;
  if (!triOk(f.oppB2b, r.ob2b === 1)) return false;
  if (!triOk(f.t34, r.t34 === 1)) return false;
  if (!atLeast(r.r, f.restMin)) return false;
  if (f.restAdv !== "any") {
    if (r.r === null || r.or === null) return false;
    const adv = r.r - r.or;
    const ok = { p2: adv >= 2, p1: adv >= 1, even: adv === 0, m1: adv <= -1, m2: adv <= -2 }[f.restAdv];
    if (!ok) return false;
  }

  if (!triOk(f.div, r.div === 1)) return false;
  if (f.conf === "conf" && r.conf !== 1) return false;
  if (f.conf === "nonconf" && r.conf !== 0) return false;
  if (!triOk(f.alt, r.alt === 1)) return false;
  if (!atLeast(r.rtg, f.roadTripMin)) return false;
  if (!triOk(f.hat, r.hat === 1)) return false;
  if (f.tz !== "any" && r.tz !== f.tz) return false;
  if (f.travel === "b2" && !(r.tzs !== null && r.tzs >= 2)) return false;
  if (f.travel === "b3" && !(r.tzs !== null && r.tzs >= 3)) return false;
  if (f.travel === "a2" && !(r.tzs !== null && r.tzs <= -2)) return false;

  if (f.gt === "reg" && r.gt !== "REG") return false;
  if (f.gt === "post" && r.gt !== "POST") return false;
  if (f.gt === "playin" && r.gt !== "PLAYIN") return false;
  if (!atLeast(r.sg, f.seriesMin)) return false;
  if (!atLeast(r.gn, f.gnMin) || !atMost(r.gn, f.gnMax)) return false;
  if (f.wd !== "any" && r.wd !== f.wd) return false;
  if (f.tip === "matinee" && !(r.k !== null && r.k < "17:00")) return false;
  if (f.tip === "late" && !(r.k !== null && r.k >= "22:00")) return false;
  if (!atLeast(r.tl, f.tlMin) || !atMost(r.tl, f.tlMax)) return false;

  if (f.rematch === "rematch" && r.met < 1) return false;
  if (f.rematch === "lost" && !(r.pmm !== null && r.pmm < 0)) return false;
  if (f.rematch === "won" && !(r.pmm !== null && r.pmm > 0)) return false;

  // creative
  if (f.ref === "over" && !(r.rof !== null && r.rof >= 0.55)) return false;
  if (f.ref === "under" && !(r.rof !== null && r.rof <= 0.45)) return false;
  if (!triOk(f.refSide, r.rsr !== null && r.rsr >= 0.55)) return false;
  if (!triOk(f.ntv, r.ntv === 1)) return false;
  if (!triOk(f.prevOt, r.pot === 1)) return false;
  if (f.record !== "any") {
    if (r.wp === null) return false;
    if (f.record === "winning" && !(r.wp > 0.5 && r.gn > 10)) return false;
    if (f.record === "losing" && !(r.wp < 0.5 && r.gn > 10)) return false;
    if (f.record === "good" && !(r.wp >= 0.6)) return false;
    if (f.record === "bad" && !(r.wp < 0.35)) return false;
  }
  if (!atMost(r.gl, f.gamesLeftMax)) return false;
  return true;
}

const range = (min: number | null, max: number | null, unit = "") => {
  if (min !== null && max !== null) return min === max ? `${min}${unit}` : `${min}–${max}${unit}`;
  if (min !== null) return `${min}+${unit}`;
  return `${max}${unit} or less`;
};

export function describeNba(f: NbaFilters, first: number, last: number): { title: string; details: string[] } {
  const where = f.site === "H" ? "home " : f.site === "A" ? "road " : "";
  const who = f.role === "fav" ? "favorites" : f.role === "dog" ? "underdogs" : "teams";
  const subject = where || f.role !== "any" ? `${where}${who}` : "all teams";
  let title: string;
  if (f.mode === "ats") title = `${f.side === "against" ? "Bet against" : "Bet on"} ${subject}`;
  else {
    const bet = f.side === "under" ? "Under" : "Over";
    title = subject === "all teams" ? `Bet the ${bet.toLowerCase()}` : `${bet} in games with ${subject}`;
  }

  const d: string[] = [];
  if (f.spMin !== null || f.spMax !== null) d.push(`spread ${range(f.spMin, f.spMax, " pts")}`);
  if (f.b2b !== "any") d.push(f.b2b === "yes" ? "back-to-back" : "not a back-to-back");
  if (f.oppB2b !== "any") d.push(f.oppB2b === "yes" ? "opponent on a back-to-back" : "opponent rested");
  if (f.t34 !== "any") d.push(f.t34 === "yes" ? "3rd game in 4 nights" : "not 3 in 4 nights");
  if (f.restMin !== null) d.push(`${f.restMin}+ days off`);
  const rest = { p2: "2+ more days of rest", p1: "more rest than opponent", even: "same rest", m1: "less rest than opponent", m2: "2+ fewer days of rest" };
  if (f.restAdv !== "any") d.push(rest[f.restAdv]);
  if (f.last === "W") d.push("won last game");
  if (f.last === "L") d.push("lost last game");
  if (f.pmMin !== null && f.pmMax === null && f.pmMin > 0) d.push(`won last game by ${f.pmMin}+`);
  else if (f.pmMax !== null && f.pmMin === null && f.pmMax < 0) d.push(`lost last game by ${-f.pmMax}+`);
  else if (f.pmMin !== null || f.pmMax !== null) d.push(`last game's margin ${range(f.pmMin, f.pmMax)}`);
  if (f.lastAts !== "any") d.push(f.lastAts === "cover" ? "covered last game" : "failed to cover last game");
  if (f.streak !== "any") d.push(`${f.streak[0] === "c" ? "covered" : "failed to cover"} ${f.streak.slice(1)}+ straight`);
  if (f.suStreak !== "any") d.push(f.suStreak === "w3" ? "won 3+ straight" : "lost 3+ straight");
  if (f.div !== "any") d.push(f.div === "yes" ? "division game" : "non-division game");
  if (f.conf !== "any") d.push(f.conf === "conf" ? "same conference" : "other conference");
  if (f.alt !== "any") d.push(f.alt === "yes" ? "at Denver/Utah (altitude)" : "not at altitude");
  if (f.roadTripMin !== null) d.push(`${f.roadTripMin}+ straight road games`);
  if (f.hat !== "any") d.push(f.hat === "yes" ? "first home game after 4+ on the road" : "not back from a long trip");
  if (f.tz !== "any") d.push(`${({ ET: "Eastern", CT: "Central", MT: "Mountain", PT: "Pacific" } as const)[f.tz]} teams`);
  const trav = { b2: "body clock 2+ hrs behind", b3: "body clock 3 hrs behind", a2: "body clock 2+ hrs ahead" };
  if (f.travel !== "any") d.push(trav[f.travel]);
  if (f.gt !== "all") d.push({ reg: "regular season", post: "playoffs", playin: "play-in" }[f.gt]);
  if (f.seriesMin !== null) d.push(`series game ${f.seriesMin}+`);
  if (f.gnMin !== null || f.gnMax !== null) d.push(`games ${range(f.gnMin, f.gnMax)} of the season`);
  if (f.wd !== "any") d.push(f.wd);
  if (f.tip !== "any") d.push(f.tip === "matinee" ? "matinee (before 5 pm ET)" : "late tip (10 pm ET+)");
  if (f.tlMin !== null || f.tlMax !== null) d.push(`total ${range(f.tlMin, f.tlMax)}`);
  const rem = { rematch: "rematch this season", lost: "lost the earlier meeting", won: "won the earlier meeting" };
  if (f.rematch !== "any") d.push(rem[f.rematch]);
  if (f.ref !== "any") d.push(f.ref === "over" ? "over-leaning crew chief" : "under-leaning crew chief");
  if (f.refSide !== "any") d.push(f.refSide === "yes" ? "crew chief favors this side" : "crew chief doesn't favor this side");
  if (f.ntv !== "any") d.push(f.ntv === "yes" ? "national TV" : "not on national TV");
  if (f.prevOt !== "any") d.push(f.prevOt === "yes" ? "after an overtime game" : "no overtime last game");
  const rec = { winning: "winning record", losing: "losing record", good: ".600+ team", bad: "under .350" };
  if (f.record !== "any") d.push(rec[f.record]);
  if (f.gamesLeftMax !== null) d.push(`${f.gamesLeftMax} or fewer regular-season games left`);
  d.push(`${nbaSeason(f.from ?? first)} to ${nbaSeason(f.to ?? last)}`);
  d.push(f.mode === "ats" ? "against the spread" : "over/under");
  return { title, details: d };
}

/** Builder filters for each NBA popular theory (pipeline/nba/analyze_nba.py). */
export const NBA_THEORY_FILTERS: Record<string, Partial<NbaFilters>> = {
  home_dogs: { site: "H", role: "dog" },
  road_b2b: { site: "A", b2b: "yes", side: "against" },
  rested_vs_b2b: { oppB2b: "yes", b2b: "no" },
  three_in_four: { t34: "yes", side: "against" },
  bounce_back: { pmMax: -20 },
  letdown: { pmMin: 20, side: "against" },
  big_favs: { role: "fav", spMin: 10, side: "against" },
  zig_zag: { gt: "post", seriesMin: 2, last: "L" },
  playoff_unders: { mode: "ou", side: "under", gt: "post" },
  altitude: { alt: "yes", side: "against" },
  home_after_trip: { hat: "yes", side: "against" },
  long_road_trip: { roadTripMin: 5, side: "against" },
  revenge: { rematch: "lost" },
  fade_hot: { streak: "c4", side: "against" },
  // creative
  ref_overs: { mode: "ou", side: "over", ref: "over" },
  ref_unders: { mode: "ou", side: "under", ref: "under" },
  ref_side: { refSide: "yes" },
  tv_favs: { ntv: "yes", role: "fav", side: "against" },
  tv_home_dogs: { ntv: "yes", site: "H", role: "dog" },
  after_ot: { prevOt: "yes", side: "against" },
  fade_ot_winners: { prevOt: "yes", last: "W", side: "against" },
  ot_b2b: { prevOt: "yes", b2b: "yes", side: "against" },
  tanking: { record: "bad", gnMin: 60, gt: "reg", side: "against" },
  resting_stars: { gamesLeftMax: 1, record: "good", side: "against" },
};

/** Each NBA Trend Scanner filter label, as builder filters. */
const NBA_SCANNER_ATOMS: Record<string, Partial<NbaFilters>> = {
  home: { site: "H" }, away: { site: "A" }, favorite: { role: "fav" }, underdog: { role: "dog" },
  "spread 0-3": { spMax: 3 }, "spread 3.5-6.5": { spMin: 3.5, spMax: 6.5 },
  "spread 7-9.5": { spMin: 7, spMax: 9.5 }, "spread 10+": { spMin: 10 },
  "division game": { div: "yes" }, "conference game": { conf: "conf" }, "other-conference game": { conf: "nonconf" },
  "back-to-back": { b2b: "yes" }, "3rd game in 4 nights": { t34: "yes" }, "2+ days rest": { restMin: 2 },
  "opponent on back-to-back": { oppB2b: "yes" }, "rest edge 1+ day": { restAdv: "p1" },
  "rest deficit 1+ day": { restAdv: "m1" },
  "body clock 2+ hrs behind": { travel: "b2" }, "body clock 2+ hrs ahead": { travel: "a2" },
  "at altitude": { alt: "yes" },
  "3rd+ straight road game": { roadTripMin: 3 }, "home after 4+ road games": { hat: "yes" },
  "won last game": { last: "W" }, "lost last game": { last: "L" },
  "lost last by 15+": { pmMax: -15 }, "won last by 15+": { pmMin: 15 },
  "lost last by 1-5": { pmMin: -5, pmMax: -1 }, "won last by 1-5": { pmMin: 1, pmMax: 5 },
  "covered last game": { lastAts: "cover" }, "failed to cover last game": { lastAts: "miss" },
  "covered 3+ straight": { streak: "c3" }, "failed to cover 3+ straight": { streak: "f3" },
  "won 3+ straight": { suStreak: "w3" }, "lost 3+ straight": { suStreak: "l3" },
  "lost last meeting": { rematch: "lost" }, "won last meeting": { rematch: "won" },
  "games 1-20": { gnMax: 20, gt: "reg" }, "games 21-60": { gnMin: 21, gnMax: 60, gt: "reg" },
  "games 61+": { gnMin: 61, gt: "reg" }, playoffs: { gt: "post" },
  "matinee (before 5 pm ET)": { tip: "matinee" }, "late tip (10 pm ET+)": { tip: "late" },
  // creative
  "over-leaning crew chief": { ref: "over" }, "under-leaning crew chief": { ref: "under" },
  "crew chief favors this side": { refSide: "yes" },
  "national TV": { ntv: "yes" }, "local TV only": { ntv: "no" },
  "after overtime game": { prevOt: "yes" },
  "winning record": { record: "winning" }, "losing record": { record: "losing" },
};

export function nbaScannerFilters(labels: string[], market: "ats" | "ou", side: string): NbaFilters {
  const sideMap: Record<string, NbaFilters["side"]> = { "bet on": "on", "bet against": "against", over: "over", under: "under" };
  let f: NbaFilters = { ...NBA_DEFAULTS, mode: market, side: sideMap[side] ?? "on" };
  for (const label of labels) f = { ...f, ...(NBA_SCANNER_ATOMS[label] ?? {}) };
  return f;
}

export const nbaBuilderLink = (f: Partial<NbaFilters>) =>
  `#/nba?${filtersToParams<NbaFilters>({ ...NBA_DEFAULTS, ...f }, NBA_DEFAULTS).toString()}`;
