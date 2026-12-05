"""
Trend Check - Phase 1 verification.

Before trusting ANY trend we must be sure the spread sign is right. If it
were flipped, every favorite would look like an underdog and every result
in Phase 2 would be garbage. This script checks it several independent ways
and prints a report (also saved to data/verification.txt).

Run after build_data.py:
    python pipeline/verify_data.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

# Famous games where everyone remembers who was favored and what happened.
# (season, game_type, home_team or None, expected favorite, expected ATS winner, note)
FAMOUS = [
    (2007, "SB", None, "NE", "NYG", "Super Bowl XLII: 18-0 Patriots ~12-pt favorites, Giants win 17-14"),
    (2007, "REG", "NYG", "NE", "NYG", "Week 17 2007: Patriots finish 16-0 winning 38-35 as ~13-pt favorites"),
    (2010, "WC", "SEA", "NO", "SEA", "'Beast Quake': 7-9 Seahawks beat ~10-pt fav Saints 41-36"),
    (2013, "SB", None, "DEN", "SEA", "Super Bowl XLVIII: Seahawks crush Broncos 43-8"),
    (2015, "SB", None, "CAR", "DEN", "Super Bowl 50: Broncos beat ~5-pt fav Panthers 24-10"),
    (2016, "SB", None, "NE", "NE", "Super Bowl LI: Patriots (-3) come back from 28-3, win 34-28"),
    (2017, "SB", None, "NE", "PHI", "Super Bowl LII: Eagles beat ~4.5-pt fav Patriots 41-33"),
    (2022, "SB", None, "PHI", "KC", "Super Bowl LVII: Chiefs beat ~1.5-pt fav Eagles 38-35"),
]

lines: list[str] = []


def say(text: str = "") -> None:
    print(text)
    lines.append(text)


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def main() -> int:
    games = pd.read_csv(DATA_DIR / "games_clean.csv")
    tg = pd.read_csv(DATA_DIR / "team_games.csv")
    played = tg[tg["played"]].copy()
    pg = games[games["played"]]
    failures = 0

    say("=" * 72)
    say("TREND CHECK - DATA VERIFICATION")
    say("=" * 72)
    say(f"Played games: {len(pg):,}  |  team-game rows: {len(played):,}  |  "
        f"seasons {pg.season.min()}-{pg.season.max()}")
    say()

    # ---------------------------------------------------------------- 1
    say("CHECK 1: famous games by hand (who was favored, who covered)")
    say("-" * 72)
    for season, gtype, home, fav, ats_winner, note in FAMOUS:
        m = (games.season == season) & (games.game_type == gtype)
        if home:
            m &= games.home_team == home
            if gtype == "REG":
                m &= games.week == 17
        row = games[m].iloc[0]
        rows = played[played.game_id == row.game_id].set_index("team")
        our_fav = rows["spread"].idxmin()  # most negative spread = favorite
        our_cover = rows["ats"].idxmax()
        line = rows.loc[our_fav, "spread"]
        ok = our_fav == fav and our_cover == ats_winner
        failures += not ok
        say(f"[{'PASS' if ok else 'FAIL'}] {note}")
        say(f"        data: {row.away_team} {int(row.away_score)} @ {row.home_team} "
            f"{int(row.home_score)} | favorite {our_fav} {line:+g} | covered: {our_cover}")
    say()

    # ---------------------------------------------------------------- 2
    say("CHECK 2: the overall cover rate")
    say("-" * 72)
    covers = (played.ats == 1).sum()
    losses = (played.ats == -1).sum()
    pushes = (played.ats == 0).sum()
    say(f"All team-games: {covers:,}-{losses:,}-{pushes:,}  "
        f"cover rate {pct(covers / (covers + losses))}  push rate {pct(pushes / len(played))}")
    say("  NOTE: this is 50.0% BY DESIGN - every game has one team that covers and")
    say("  one that doesn't. So it can't catch a flipped sign. Checks 3-5 can.")
    # Each game must be exactly one cover + one loss, or two pushes.
    per_game = played.groupby("game_id")["ats"].sum()
    bad = int((per_game != 0).sum())
    failures += bad > 0
    say(f"  [{'PASS' if bad == 0 else 'FAIL'}] games where both sides don't mirror: {bad}")
    say()

    # ---------------------------------------------------------------- 3
    say("CHECK 3: favorites vs underdogs (a flipped sign would wreck this)")
    say("-" * 72)
    fav = played[played.role == "fav"]
    fav_su = (fav.win_loss == 1).mean()
    fav_ats = (fav.ats == 1).sum() / (fav.ats != 0).sum()
    say(f"Favorites win straight up: {pct(fav_su)}   (expected roughly 65-68%)")
    say(f"Favorites cover the spread: {pct(fav_ats)}   (expected roughly 47-51%)")
    ok = 0.62 < fav_su < 0.72 and 0.45 < fav_ats < 0.53
    failures += not ok
    say(f"  [{'PASS' if ok else 'FAIL'}] if the sign were flipped, 'favorites' would cover ~80%")
    say()

    # ---------------------------------------------------------------- 4
    say("CHECK 4: the line predicts the score")
    say("-" * 72)
    corr = np.corrcoef(pg.spread_line, pg.result)[0, 1]
    ats_mean = (pg.result - pg.spread_line).mean()
    say(f"Correlation of nflverse spread_line with home margin: {corr:+.3f}  (should be clearly positive)")
    say(f"Average home margin minus spread_line: {ats_mean:+.2f} pts  (should be near 0)")
    ok = corr > 0.3 and abs(ats_mean) < 1
    failures += not ok
    say(f"  [{'PASS' if ok else 'FAIL'}] positive spread_line = home team favored")
    say()

    # ---------------------------------------------------------------- 5
    say("CHECK 5: spread agrees with the moneyline (games that have moneylines)")
    say("-" * 72)
    try:
        import nflreadpy as nfl

        raw = nfl.load_schedules().to_pandas()
        ml = raw[raw.home_moneyline.notna() & raw.spread_line.notna() & (raw.spread_line != 0)]
        agree = ((ml.spread_line > 0) == (ml.home_moneyline < ml.away_moneyline)).mean()
        say(f"{len(ml):,} games: spread favorite = moneyline favorite in {pct(agree)}")
        failures += agree < 0.97
        say(f"  [{'PASS' if agree >= 0.97 else 'FAIL'}]")
    except Exception as err:  # noqa: BLE001
        say(f"  skipped ({err})")
    say()

    # ---------------------------------------------------------------- 6
    say("CHECK 6: other base rates")
    say("-" * 72)
    home = played[played.site == "H"]
    home_ats = (home.ats == 1).sum() / (home.ats != 0).sum()
    say(f"Home teams cover: {pct(home_ats)}")
    ou = pg.assign(ou=np.sign(pg.total - pg.total_line))
    say(f"Overs hit: {pct((ou.ou == 1).sum() / (ou.ou != 0).sum())}  "
        f"(pushes {int((ou.ou == 0).sum())})")
    biggest = played.nsmallest(3, "spread")[["season", "week", "team", "opp", "spread", "margin"]]
    say("Largest spreads in the data:")
    for r in biggest.itertuples():
        say(f"  {r.season} wk{r.week}: {r.team} {r.spread:+g} vs {r.opp}, won by {r.margin:+g}")
    say()

    # ---------------------------------------------------------------- 7
    say("CHECK 7: rest days and byes")
    say("-" * 72)
    reg = played[(played.week > 1) & ~played.is_playoff]
    match = (reg.rest == reg.days_since_prev).mean()
    say(f"nflverse rest = days since team's previous game (weeks 2+, reg season): {pct(match)}")
    by_season = played[~played.is_playoff].groupby("season")["off_bye"].sum()
    say(f"Off-bye team-games per season: min {by_season.min()}, max {by_season.max()} "
        f"(about one per team per year; 2020 COVID reschedules add a few)")
    say(f"Short-week (rest <= 4) team-games: {int(played.short_week.sum()):,}")
    say()

    # ---------------------------------------------------------------- 8
    say("CHECK 8: missing data")
    say("-" * 72)
    out = pg[pg.roof == "outdoors"]
    say(f"Outdoor games missing wind: {pct(out.wind.isna().mean())}, missing temp: {pct(out.temp.isna().mean())}")
    say(f"Games with unknown kickoff slot (1999 non-Monday): "
        f"{int(played.kick_slot.isna().sum() // 2)}")
    say()

    # ---------------------------------------------------------------- 9
    say("CHECK 9: eyeball one season (2007 Patriots)")
    say("-" * 72)
    cols = ["week", "opp", "site", "spread", "margin", "ats", "prev_margin", "ats_streak", "rest", "off_bye"]
    say(played[(played.team == "NE") & (played.season == 2007)][cols].head(10).to_string(index=False))
    say()

    say("=" * 72)
    say("ALL CHECKS PASSED" if failures == 0 else f"{failures} CHECK(S) FAILED")
    (DATA_DIR / "verification.txt").write_text("\n".join(lines), encoding="utf-8")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
