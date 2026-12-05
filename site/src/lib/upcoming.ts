// Helpers for upcoming (not yet played) games, for both sports.
import type { BaseRow } from "./data";
import type { BetFilters } from "./filters";
import { fmtLine } from "./stats";

const weekOf = (r: BaseRow) => (r as BaseRow & { w?: number }).w;

/**
 * Both team-rows of every game in the next slate that has lines posted:
 * NFL = the next week; NBA = the next day with games.
 */
export function nextSlateRows<R extends BaseRow>(rows: R[]): R[] {
  // Today's date (local) as YYYY-MM-DD; old unplayed games (postponed or
  // canceled) are never "upcoming".
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const upcoming = rows.filter((r) => !r.played && r.sp !== null && r.d >= today);
  if (!upcoming.length) return [];
  if (weekOf(upcoming[0]) !== undefined) {
    const season = Math.max(...upcoming.map((r) => r.s));
    const week = Math.min(...upcoming.filter((r) => r.s === season).map((r) => weekOf(r)!));
    return upcoming.filter((r) => r.s === season && weekOf(r) === week);
  }
  const day = upcoming.map((r) => r.d).sort()[0];
  return upcoming.filter((r) => r.d === day);
}

/** "2026 · Week 13" (NFL) or "Sat, Dec 6" (NBA). */
export function slateLabel(r: BaseRow): string {
  const w = weekOf(r);
  if (w !== undefined) return `${r.s} · ${r.gt === "REG" ? `Week ${w}` : r.gt}`;
  const [y, m, d] = r.d.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "Sun 1:00 pm ET" */
export function fmtKick(r: BaseRow): string {
  if (!r.k) return r.wd;
  const [h, m] = r.k.split(":").map(Number);
  const h12 = ((h + 11) % 12) + 1;
  return `${r.wd.slice(0, 3)} ${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"} ET`;
}

/** "AWAY @ HOME", written the same way from either team's row. */
export function gameName(r: BaseRow): string {
  if (r.site === "A") return `${r.t} @ ${r.o}`;
  if (r.site === "H") return `${r.o} @ ${r.t}`;
  return `${r.t} vs ${r.o}`;
}

/** Exactly what you'd bet, e.g. "BUF -8.5" or "Under 44.5". */
export function betText(r: BaseRow, f: BetFilters): string {
  if (f.mode === "ou") return `${f.side === "under" ? "Under" : "Over"} ${r.tl}`;
  if (f.side === "on") return `${r.t} ${fmtLine(r.sp)}`;
  return `${r.o} ${fmtLine(r.sp === null ? null : -r.sp)}`;
}
