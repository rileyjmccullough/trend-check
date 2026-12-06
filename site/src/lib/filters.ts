// The Trend Builder's filters: their defaults, how they're saved in the URL,
// how they match rows, and how they're described in plain English.
// The matching logic mirrors pipeline/test_theories.py so numbers agree.

import type { BaseRow, Row } from "./data";

type Tri = "any" | "yes" | "no";

export interface Filters {
  mode: "ats" | "ou"; // against the spread, or over/under
  side: "on" | "against" | "over" | "under";
  site: "any" | "H" | "A";
  role: "any" | "fav" | "dog";
  spMin: number | null; // spread size in points (always positive)
  spMax: number | null;
  last: "any" | "W" | "L"; // last week's straight-up result
  pmMin: number | null; // last week's margin range
  pmMax: number | null;
  lastAts: "any" | "cover" | "miss";
  streak: "any" | "c2" | "c3" | "f2" | "f3";
  short: Tri; // short week (4 or fewer days rest)
  bye: Tri; // off a bye
  restAdv: "any" | "p3" | "p1" | "even" | "m1" | "m3";
  div: Tri;
  prime: Tri;
  kick: "any" | "early" | "late" | "night";
  wd: "any" | "Thursday" | "Saturday" | "Sunday" | "Monday";
  roof: "any" | "outdoors" | "indoors";
  wind: number | null; // minimum wind mph
  tempMin: number | null;
  tempMax: number | null;
  gt: "all" | "reg" | "post";
  from: number | null; // seasons
  to: number | null;
  wkMin: number | null; // weeks
  wkMax: number | null;
  tlMin: number | null; // game total line
  tlMax: number | null;
  rematch: "any" | "rematch" | "lost" | "won";
  tz: "any" | "ET" | "CT" | "MT" | "PT"; // team's home time zone
  travel: "any" | "b2" | "b3" | "a2"; // body clock vs game time
  // creative
  ref: "any" | "over" | "under"; // referee's earlier-season over rate >= 55% / <= 45%
  qb: Tri; // new starting QB
  oppQb: Tri; // opponent has a new starting QB
  newCoach: Tri; // first-year head coach
  prevOt: Tri; // last game went to overtime
  record: "any" | "winning" | "losing" | "bad"; // bad = under .400
  nextGame: "any" | "div" | "prime"; // look-ahead: next game is division / night
  climate: "any" | "dome" | "warm" | "soft" | "cold"; // soft = dome or warm
  alt: Tri; // road game at Denver
  surface: "any" | "grass" | "turf";
  oppTz: "any" | "ET" | "CT" | "MT" | "PT";
}

export const DEFAULTS: Filters = {
  mode: "ats", side: "on", site: "any", role: "any", spMin: null, spMax: null,
  last: "any", pmMin: null, pmMax: null, lastAts: "any", streak: "any",
  short: "any", bye: "any", restAdv: "any", div: "any", prime: "any",
  kick: "any", wd: "any", roof: "any", wind: null, tempMin: null, tempMax: null,
  gt: "all", from: null, to: null, wkMin: null, wkMax: null, tlMin: null, tlMax: null,
  rematch: "any", tz: "any", travel: "any",
  ref: "any", qb: "any", oppQb: "any", newCoach: "any", prevOt: "any", record: "any",
  nextGame: "any", climate: "any", alt: "any", surface: "any", oppTz: "any",
};

const NUMBER_KEYS = new Set<keyof Filters>([
  "spMin", "spMax", "pmMin", "pmMax", "wind", "tempMin", "tempMax",
  "from", "to", "wkMin", "wkMax", "tlMin", "tlMax",
]);

// ---- URL <-> filters ----------------------------------------------------------
// Only filters that differ from the defaults go in the URL, so links stay short.

// These work for any sport: pass that sport's defaults (and number fields).
export function filtersToParams<F extends object>(f: F, defaults: F = DEFAULTS as unknown as F): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(defaults) as (keyof F)[]) {
    if (f[key] !== defaults[key] && f[key] !== null) params.set(String(key), String(f[key]));
  }
  return params;
}

export function paramsToFilters<F extends object = Filters>(
  params: URLSearchParams,
  defaults: F = DEFAULTS as unknown as F,
  numberKeys: Set<string> = NUMBER_KEYS as Set<string>,
): F {
  const f: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
  for (const key of Object.keys(defaults)) {
    const v = params.get(key);
    if (v === null) continue;
    if (numberKeys.has(key)) {
      const num = Number(v);
      if (Number.isFinite(num)) f[key] = num;
    } else f[key] = v;
  }
  return f as unknown as F;
}

// ---- matching -----------------------------------------------------------------

const triOk = (want: Tri, has: boolean) => want === "any" || (want === "yes") === has;
const atLeast = (v: number | null, min: number | null) => min === null || (v !== null && v >= min);
const atMost = (v: number | null, max: number | null) => max === null || (v !== null && v <= max);

/** Does this team-game fit the filters? (Season range is checked separately.) */
export function matchRow(r: Row, f: Filters): boolean {
  if (r.sp === null) return false; // no betting line = can't grade it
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
    const s = r.stk;
    if (s === null) return false;
    if (f.streak === "c2" && s < 2) return false;
    if (f.streak === "c3" && s < 3) return false;
    if (f.streak === "f2" && s > -2) return false;
    if (f.streak === "f3" && s > -3) return false;
  }

  const shortWeek = r.r !== null && r.r <= 4 && r.w > 1;
  if (!triOk(f.short, shortWeek)) return false;
  if (!triOk(f.bye, r.bye === 1)) return false;
  if (f.restAdv !== "any") {
    if (r.r === null || r.or === null) return false;
    const adv = r.r - r.or;
    const ok = { p3: adv >= 3, p1: adv >= 1, even: adv === 0, m1: adv <= -1, m3: adv <= -3 }[f.restAdv];
    if (!ok) return false;
  }

  if (!triOk(f.div, r.div === 1)) return false;
  if (!triOk(f.prime, r.pt === 1)) return false;
  if (f.kick !== "any" && r.ks !== f.kick) return false;
  if (f.wd !== "any" && r.wd !== f.wd) return false;

  if (f.roof === "outdoors" && r.roof !== "outdoors") return false;
  if (f.roof === "indoors" && r.roof !== "dome" && r.roof !== "closed") return false;
  if (!atLeast(r.wnd, f.wind)) return false;
  if (!atLeast(r.tmp, f.tempMin) || !atMost(r.tmp, f.tempMax)) return false;

  if (f.gt === "reg" && r.gt !== "REG") return false;
  if (f.gt === "post" && r.gt === "REG") return false;
  if (!atLeast(r.w, f.wkMin) || !atMost(r.w, f.wkMax)) return false;
  if (!atLeast(r.tl, f.tlMin) || !atMost(r.tl, f.tlMax)) return false;

  if (f.rematch === "rematch" && r.met < 1) return false;
  if (f.rematch === "lost" && !(r.pmm !== null && r.pmm < 0)) return false;
  if (f.rematch === "won" && !(r.pmm !== null && r.pmm > 0)) return false;

  if (f.tz !== "any" && r.tz !== f.tz) return false;
  if (f.travel === "b2" && !(r.tzs !== null && r.tzs >= 2)) return false;
  if (f.travel === "b3" && !(r.tzs !== null && r.tzs >= 3)) return false;
  if (f.travel === "a2" && !(r.tzs !== null && r.tzs <= -2)) return false;

  // creative
  if (f.ref === "over" && !(r.rof !== null && r.rof >= 0.55)) return false;
  if (f.ref === "under" && !(r.rof !== null && r.rof <= 0.45)) return false;
  if (!triOk(f.qb, r.qbc === 1)) return false;
  if (!triOk(f.oppQb, r.oqbc === 1)) return false;
  if (!triOk(f.newCoach, r.nc === 1)) return false;
  if (!triOk(f.prevOt, r.pot === 1)) return false;
  if (f.record !== "any") {
    if (r.wp === null) return false;
    if (f.record === "winning" && !(r.wp > 0.5 && r.gb >= 4)) return false;
    if (f.record === "losing" && !(r.wp < 0.5 && r.gb >= 4)) return false;
    if (f.record === "bad" && !(r.wp < 0.4)) return false;
  }
  if (f.nextGame === "div" && r.nd !== 1) return false;
  if (f.nextGame === "prime" && r.np !== 1) return false;
  if (f.climate === "soft" ? r.clim === "cold" : f.climate !== "any" && r.clim !== f.climate) return false;
  if (!triOk(f.alt, r.alt === 1)) return false;
  if (f.surface !== "any" && r.surf !== f.surface) return false;
  if (f.oppTz !== "any" && r.otz !== f.oppTz) return false;
  return true;
}

/** The filter fields every sport shares. */
export interface BetFilters {
  mode: "ats" | "ou";
  side: "on" | "against" | "over" | "under";
  from: number | null;
  to: number | null;
}

const inSeasons = (r: BaseRow, f: BetFilters) =>
  (f.from === null || r.s >= f.from) && (f.to === null || r.s <= f.to);

/**
 * All rows that count as bets for this trend.
 * - Spread bets: if BOTH teams in a game match, skip the game (you'd be
 *   betting both sides - always one win and one loss).
 * - Totals: one bet per game, even if both teams match.
 * `match` is the sport's row-matching function (NFL's matchRow by default).
 */
export function selectBets<R extends BaseRow, F extends BetFilters>(
  rows: R[],
  f: F,
  opts: { played: boolean; useSeasons: boolean },
  match: (r: R, f: F) => boolean = matchRow as unknown as (r: R, f: F) => boolean,
): R[] {
  // Row numbers (r.i) of every matching row. Both rows of a game are always
  // passed in together, so a game's mirror row is checked here too.
  const hit = new Set<number>();
  for (const r of rows) {
    if (f.mode === "ou" && r.tl === null) continue; // no total posted = no over/under bet
    if (r.played === opts.played && (!opts.useSeasons || inSeasons(r, f)) && match(r, f)) hit.add(r.i);
  }
  const out: R[] = [];
  for (const r of rows) {
    if (!hit.has(r.i)) continue;
    const both = hit.has(r.mirror);
    if (f.mode === "ats" ? !both : !both || r.i < r.mirror) out.push(r);
  }
  return out;
}

/** +1 win / -1 loss / 0 push for the chosen side. */
export function betResult(r: BaseRow, f: BetFilters): number {
  if (f.mode === "ats") return f.side === "against" ? -(r.ats ?? 0) : (r.ats ?? 0);
  return f.side === "under" ? -(r.ou ?? 0) : (r.ou ?? 0);
}

// ---- plain-English description ----------------------------------------------

const range = (min: number | null, max: number | null, unit = "") => {
  if (min !== null && max !== null) return min === max ? `${min}${unit}` : `${min}–${max}${unit}`;
  if (min !== null) return `${min}+${unit}`;
  return `${max}${unit} or less`;
};

export function describe(f: Filters, firstSeason: number, lastSeason: number): { title: string; details: string[] } {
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
  if (f.last === "W") d.push("won last week");
  if (f.last === "L") d.push("lost last week");
  if (f.pmMin !== null && f.pmMax === null && f.pmMin > 0) d.push(`won by ${f.pmMin}+ last week`);
  else if (f.pmMax !== null && f.pmMin === null && f.pmMax < 0) d.push(`lost by ${-f.pmMax}+ last week`);
  else if (f.pmMin !== null || f.pmMax !== null) d.push(`last week's margin ${range(f.pmMin, f.pmMax)}`);
  if (f.lastAts === "cover") d.push("covered last week");
  if (f.lastAts === "miss") d.push("failed to cover last week");
  const streaks = { c2: "covered 2+ straight", c3: "covered 3+ straight", f2: "failed to cover 2+ straight", f3: "failed to cover 3+ straight" };
  if (f.streak !== "any") d.push(streaks[f.streak]);
  if (f.short !== "any") d.push(f.short === "yes" ? "short week" : "not a short week");
  if (f.bye !== "any") d.push(f.bye === "yes" ? "off a bye" : "not off a bye");
  const rest = { p3: "3+ more days of rest", p1: "more rest than opponent", even: "same rest as opponent", m1: "less rest than opponent", m3: "3+ fewer days of rest" };
  if (f.restAdv !== "any") d.push(rest[f.restAdv]);
  if (f.div !== "any") d.push(f.div === "yes" ? "division game" : "non-division game");
  if (f.prime !== "any") d.push(f.prime === "yes" ? "primetime" : "not primetime");
  const kick = { early: "early kickoff", late: "late-afternoon kickoff", night: "night kickoff" };
  if (f.kick !== "any") d.push(kick[f.kick]);
  if (f.wd !== "any") d.push(f.wd);
  if (f.roof !== "any") d.push(f.roof === "outdoors" ? "outdoors" : "dome / closed roof");
  if (f.wind !== null) d.push(`wind ${f.wind}+ mph`);
  if (f.tempMin !== null || f.tempMax !== null) d.push(`temp ${range(f.tempMin, f.tempMax, "°F")}`);
  if (f.gt !== "all") d.push(f.gt === "reg" ? "regular season" : "playoffs");
  if (f.wkMin !== null || f.wkMax !== null) d.push(`weeks ${range(f.wkMin, f.wkMax)}`);
  if (f.tlMin !== null || f.tlMax !== null) d.push(`total ${range(f.tlMin, f.tlMax)}`);
  const rem = { rematch: "rematch this season", lost: "lost the earlier meeting", won: "won the earlier meeting" };
  if (f.rematch !== "any") d.push(rem[f.rematch]);
  if (f.tz !== "any") d.push(`${({ ET: "Eastern", CT: "Central", MT: "Mountain", PT: "West Coast" } as const)[f.tz]} teams`);
  const trav = { b2: "body clock 2+ hrs behind", b3: "body clock 3 hrs behind", a2: "body clock 2+ hrs ahead" };
  if (f.travel !== "any") d.push(trav[f.travel]);
  if (f.oppTz !== "any") d.push(`vs ${({ ET: "Eastern", CT: "Central", MT: "Mountain", PT: "West Coast" } as const)[f.oppTz]} teams`);
  if (f.ref !== "any") d.push(f.ref === "over" ? "over-leaning referee" : "under-leaning referee");
  if (f.qb !== "any") d.push(f.qb === "yes" ? "new starting QB" : "same QB as last game");
  if (f.oppQb !== "any") d.push(f.oppQb === "yes" ? "opponent has a new QB" : "opponent's usual QB");
  if (f.newCoach !== "any") d.push(f.newCoach === "yes" ? "first-year coach" : "returning coach");
  if (f.prevOt !== "any") d.push(f.prevOt === "yes" ? "after an overtime game" : "no overtime last game");
  const rec = { winning: "winning record", losing: "losing record", bad: "under .400" };
  if (f.record !== "any") d.push(rec[f.record]);
  if (f.nextGame !== "any") d.push(f.nextGame === "div" ? "next game: division" : "next game: night");
  const clim = { dome: "dome team", warm: "warm-weather team", soft: "dome or warm-weather team", cold: "cold-weather team" };
  if (f.climate !== "any") d.push(clim[f.climate]);
  if (f.alt !== "any") d.push(f.alt === "yes" ? "at Denver" : "not at Denver");
  if (f.surface !== "any") d.push(`${f.surface} field`);
  d.push(`${f.from ?? firstSeason}–${f.to ?? lastSeason}`);
  d.push(f.mode === "ats" ? "against the spread" : "over/under");
  return { title, details: d };
}

// ---- links from the Theories and Scanner pages ------------------------------

/** Builder filters for each popular theory (Wong teasers can't be expressed). */
export const THEORY_FILTERS: Record<string, Partial<Filters>> = {
  home_dogs: { site: "H", role: "dog" },
  off_bye: { bye: "yes" },
  tnf_road: { wd: "Thursday", kick: "night", site: "A", short: "yes", side: "against" },
  bounce_back: { pmMax: -14 },
  letdown: { pmMin: 21, side: "against" },
  big_favs: { role: "fav", spMin: 10, side: "against" },
  div_dogs: { div: "yes", role: "dog" },
  prime_dogs: { prime: "yes", role: "dog" },
  west_early: { tz: "PT", site: "A", travel: "b3", kick: "early", side: "against" },
  rest_adv: { restAdv: "p3" },
  revenge: { rematch: "lost" },
  fade_hot: { streak: "c3", side: "against" },
  wind_unders: { mode: "ou", side: "under", roof: "outdoors", wind: 15 },
  // creative
  ref_overs: { mode: "ou", side: "over", ref: "over" },
  ref_unders: { mode: "ou", side: "under", ref: "under" },
  soft_in_cold: { climate: "soft", site: "A", roof: "outdoors", tempMax: 35, side: "against" },
  cold_in_heat: { climate: "cold", site: "A", tempMin: 85, side: "against" },
  qb_change: { qb: "yes", side: "against" },
  new_coach_early: { newCoach: "yes", wkMax: 4, gt: "reg", side: "against" },
  after_ot: { prevOt: "yes", side: "against" },
  bad_teams_late: { record: "bad", wkMin: 13, gt: "reg" },
  lookahead: { role: "fav", spMin: 3, nextGame: "div", div: "no", gt: "reg", side: "against" },
  west_at_night: { tz: "PT", oppTz: "ET", prime: "yes" },
  denver_altitude: { alt: "yes", side: "against" },
};

/** Each Trend Scanner filter label, translated into builder filters. */
const SCANNER_ATOMS: Record<string, Partial<Filters>> = {
  home: { site: "H" }, away: { site: "A" },
  favorite: { role: "fav" }, underdog: { role: "dog" },
  "spread 0-3": { spMax: 3 }, "spread 3.5-6.5": { spMin: 3.5, spMax: 6.5 },
  "spread 7-9.5": { spMin: 7, spMax: 9.5 }, "spread 10+": { spMin: 10 },
  "division game": { div: "yes" }, "non-division game": { div: "no" },
  "early kickoff": { kick: "early" }, "late-afternoon kickoff": { kick: "late" }, "night game": { kick: "night" },
  Thursday: { wd: "Thursday" }, Saturday: { wd: "Saturday" }, Sunday: { wd: "Sunday" }, Monday: { wd: "Monday" },
  "regular season": { gt: "reg" }, playoffs: { gt: "post" },
  "won last week": { last: "W" }, "lost last week": { last: "L" },
  "lost by 14+ last week": { pmMax: -14 }, "won by 14+ last week": { pmMin: 14 },
  "won by 21+ last week": { pmMin: 21 }, "lost by 1-7 last week": { pmMin: -7, pmMax: -1 },
  "won by 1-7 last week": { pmMin: 1, pmMax: 7 },
  "covered last week": { lastAts: "cover" }, "failed to cover last week": { lastAts: "miss" },
  "covered 2+ straight": { streak: "c2" }, "covered 3+ straight": { streak: "c3" },
  "failed to cover 2+ straight": { streak: "f2" }, "failed to cover 3+ straight": { streak: "f3" },
  "short week": { short: "yes" }, "off a bye": { bye: "yes" },
  "rest edge 3+ days": { restAdv: "p3" }, "rest deficit 3+ days": { restAdv: "m3" },
  outdoors: { roof: "outdoors" }, "dome/closed roof": { roof: "indoors" },
  "temp 32F or colder": { tempMax: 32 }, "temp 80F+": { tempMin: 80 }, "wind 15+ mph": { wind: 15 },
  "body clock 2+ hrs behind": { travel: "b2" }, "body clock 2+ hrs ahead": { travel: "a2" },
  "rematch this season": { rematch: "rematch" }, "lost last meeting": { rematch: "lost" },
  "won last meeting": { rematch: "won" },
  "weeks 1-4": { wkMax: 4, gt: "reg" }, "weeks 5-12": { wkMin: 5, wkMax: 12, gt: "reg" },
  "weeks 13+": { wkMin: 13, gt: "reg" },
  "total 40 or less": { tlMax: 40 }, "total 40.5-46.5": { tlMin: 40.5, tlMax: 46.5 }, "total 47+": { tlMin: 47 },
  // creative
  "over-leaning referee": { ref: "over" }, "under-leaning referee": { ref: "under" },
  "new starting QB": { qb: "yes" }, "opponent has new QB": { oppQb: "yes" },
  "first-year coach": { newCoach: "yes" }, "after overtime game": { prevOt: "yes" },
  "winning record": { record: "winning" }, "losing record": { record: "losing" },
  "next game is division": { nextGame: "div" }, "next game is at night": { nextGame: "prime" },
  "dome team": { climate: "dome" }, "warm-weather team": { climate: "warm" }, "cold-weather team": { climate: "cold" },
  "grass field": { surface: "grass" }, "turf field": { surface: "turf" },
};

export function scannerFilters(labels: string[], market: "ats" | "ou", side: string): Filters {
  const sideMap: Record<string, Filters["side"]> = { "bet on": "on", "bet against": "against", over: "over", under: "under" };
  let f: Filters = { ...DEFAULTS, mode: market, side: sideMap[side] ?? "on" };
  for (const label of labels) f = { ...f, ...(SCANNER_ATOMS[label] ?? {}) };
  return f;
}

export const builderLink = (f: Partial<Filters>) =>
  `#/?${filtersToParams<Filters>({ ...DEFAULTS, ...f }).toString()}`;
