"""
Trend Check NBA - verify the lines before trusting anything.

Checks:
  1. Famous NBA Finals games by hand (who was favored, who covered)
  2. Favorites win straight up ~65-70% but cover only ~50%
  3. The line predicts the margin; average error near 0
  4. Spread favorite agrees with moneyline favorite
  5. Coverage: how many games have a line, and from how many sportsbooks
  6. Optional cross-check against an independent archive (if a path is given)

Run:  python pipeline/nba/verify_nba.py [path/to/OddsData.sqlite]
Exits with code 1 if a check fails, so the daily refresh stops on bad data.
"""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
NBA_DIR = ROOT / "data" / "nba"

# (date, home, away, expected favorite, expected ATS winner, note)
FAMOUS = [
    ("2013-06-20", "MIA", "SA", "MIA", "MIA", "2013 Finals Game 7: Heat (~-5) beat Spurs 95-88"),
    ("2016-06-19", "GS", "CLE", "GS", "CLE", "2016 Finals Game 7: Cavs beat 73-win Warriors 93-89"),
    ("2019-06-13", "GS", "TOR", "GS", "TOR", "2019 Finals Game 6: Raptors win the title 114-110 at Oracle"),
    ("2021-07-20", "MIL", "PHX", "MIL", "MIL", "2021 Finals Game 6: Bucks (~-4.5) clinch 105-98"),
    ("2023-06-12", "DEN", "MIA", "DEN", "MIA", "2023 Finals Game 5: Nuggets (~-9) clinch 94-89"),
    ("2024-06-17", "BOS", "DAL", "BOS", "BOS", "2024 Finals Game 5: Celtics clinch 106-88"),
]

# Full names used by the independent archive -> ESPN codes.
FULL_NAMES = {
    "Atlanta Hawks": "ATL", "Boston Celtics": "BOS", "Brooklyn Nets": "BKN", "Charlotte Hornets": "CHA",
    "Charlotte Bobcats": "CHA", "Chicago Bulls": "CHI", "Cleveland Cavaliers": "CLE", "Dallas Mavericks": "DAL",
    "Denver Nuggets": "DEN", "Detroit Pistons": "DET", "Golden State Warriors": "GS", "Houston Rockets": "HOU",
    "Indiana Pacers": "IND", "LA Clippers": "LAC", "Los Angeles Clippers": "LAC", "Los Angeles Lakers": "LAL",
    "Memphis Grizzlies": "MEM", "Miami Heat": "MIA", "Milwaukee Bucks": "MIL", "Minnesota Timberwolves": "MIN",
    "New Orleans Pelicans": "NO", "New Orleans Hornets": "NO", "New York Knicks": "NY", "Oklahoma City Thunder": "OKC",
    "Orlando Magic": "ORL", "Philadelphia 76ers": "PHI", "Phoenix Suns": "PHX", "Portland Trail Blazers": "POR",
    "Sacramento Kings": "SAC", "San Antonio Spurs": "SA", "Toronto Raptors": "TOR", "Utah Jazz": "UTAH",
    "Washington Wizards": "WSH",
}

lines: list[str] = []


def say(s: str = "") -> None:
    print(s)
    lines.append(s)


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def cross_check(games: pd.DataFrame, sqlite_path: str) -> bool:
    """Compare ESPN's consensus lines to an independent archive where both have the game."""
    con = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
    tables = [r[0] for r in con.execute("select name from sqlite_master where type='table'") if r[0].startswith("odds_")]
    frames = []
    for tname in tables:
        cols = [r[1] for r in con.execute(f'pragma table_info("{tname}")')]
        if not {"Date", "Home", "Away", "OU", "Spread", "ML_Home", "ML_Away"} <= set(cols):
            continue
        frames.append(pd.read_sql(f'select Date, Home, Away, OU, Spread, ML_Home, ML_Away from "{tname}"', con))
    arc = pd.concat(frames).drop_duplicates(["Date", "Home", "Away"])
    # The archive stores some numbers as text; convert (anything odd becomes blank).
    arc["Spread"] = pd.to_numeric(arc["Spread"], errors="coerce")
    arc["OU"] = pd.to_numeric(arc["OU"], errors="coerce")
    arc["home"] = arc["Home"].map(FULL_NAMES)
    arc["away"] = arc["Away"].map(FULL_NAMES)
    arc["date"] = pd.to_datetime(arc["Date"], errors="coerce").dt.strftime("%Y-%m-%d")
    arc = arc.dropna(subset=["home", "away", "date"])
    m = games.merge(arc, on=["date", "home", "away"], how="inner")
    m = m[m["home_line"].notna() & m["OU"].notna() & (m["OU"] > 0) & m["Spread"].notna()]
    m = m[m["completed"] == 1]
    spread_diff = (m["home_line"].abs() - m["Spread"].abs()).abs()
    total_diff = (m["total_line"] - m["OU"]).abs()
    say(f"Games found in both sources: {len(m):,}")
    say(f"Spread size: same within 1 point in {pct((spread_diff <= 1).mean())} (median gap {spread_diff.median():.1f})")
    say(f"Total: same within 2 points in {pct((total_diff <= 2).mean())} (median gap {total_diff.median():.1f})")
    # The sources don't always match because the archive often has EARLIER
    # lines. Closing lines are the most accurate, so the fair test is: which
    # source predicts the actual results better? (The archive's spread has no
    # sign, so we give it the moneyline favorite's sign.)
    margin = m["home_score"] - m["away_score"]
    points = m["home_score"] + m["away_score"]
    home_fav = pd.to_numeric(m["ML_Home"], errors="coerce") < pd.to_numeric(m["ML_Away"], errors="coerce")
    arc_line = m["Spread"].abs() * np.where(home_fav, -1, 1)
    ours_s, arc_s = (margin + m["home_line"]).abs().mean(), (margin + arc_line).abs().mean()
    ours_t, arc_t = (points - m["total_line"]).abs().mean(), (points - m["OU"]).abs().mean()
    say(f"Average miss on the margin: ours {ours_s:.2f} pts vs archive {arc_s:.2f} pts")
    say(f"Average miss on the total: ours {ours_t:.2f} pts vs archive {arc_t:.2f} pts")
    ok = ours_s <= arc_s + 0.05 and ours_t <= arc_t + 0.05
    say(f"  [{'PASS' if ok else 'FAIL'}] our lines predict results at least as well as the independent archive")
    return ok


def main() -> int:
    games = pd.read_csv(NBA_DIR / "nba_games_raw.csv", dtype={"event_id": str})
    tg = pd.read_csv(NBA_DIR / "nba_team_games.csv", dtype={"game_id": str})
    played = tg[tg["played"] & tg["spread"].notna()]
    pg = games[(games["completed"] == 1) & games["home_line"].notna()].copy()
    pg["margin"] = pg["home_score"] - pg["away_score"]
    failures = 0

    say("=" * 72)
    say("TREND CHECK NBA - DATA VERIFICATION")
    say("=" * 72)
    first, last = int(pg.season.min()), int(pg.season.max())
    say(f"Played games with a line: {len(pg):,} | seasons {first - 1}-{str(first)[2:]} to {last - 1}-{str(last)[2:]}")
    say()

    say("CHECK 1: famous games by hand")
    say("-" * 72)
    for day, home, away, fav, cover, note in FAMOUS:
        rows = played[(played.date == day) & (played.team.isin([home, away])) & (played.opp.isin([home, away]))]
        if len(rows) != 2:
            say(f"[FAIL] {note}: game not found")
            failures += 1
            continue
        r = rows.set_index("team")
        our_fav, our_cover = r["spread"].idxmin(), r["ats"].idxmax()
        ok = our_fav == fav and our_cover == cover
        failures += not ok
        say(f"[{'PASS' if ok else 'FAIL'}] {note}")
        say(f"        data: {away} {int(r.loc[away, 'points_for'])} @ {home} {int(r.loc[home, 'points_for'])} | "
            f"favorite {our_fav} {r.loc[our_fav, 'spread']:+g} | covered: {our_cover}")
    say()

    say("CHECK 2: favorites")
    say("-" * 72)
    fav = played[played.role == "fav"]
    su = (fav.win_loss == 1).mean()
    ats = (fav.ats == 1).sum() / (fav.ats != 0).sum()
    say(f"Favorites win straight up {pct(su)} (expect ~65-72%), cover {pct(ats)} (expect ~47-52%)")
    ok = 0.62 < su < 0.75 and 0.45 < ats < 0.54
    failures += not ok
    say(f"  [{'PASS' if ok else 'FAIL'}] a flipped sign would make favorites cover ~80%")
    say()

    say("CHECK 3: the line predicts the margin")
    say("-" * 72)
    corr = np.corrcoef(-pg.home_line, pg.margin)[0, 1]
    err = (pg.margin + pg.home_line).mean()
    say(f"Correlation of the home line with home margin: {corr:+.3f}; average miss {err:+.2f} pts")
    ok = corr > 0.35 and abs(err) < 1
    failures += not ok
    say(f"  [{'PASS' if ok else 'FAIL'}]")
    say()

    say("CHECK 4: spread favorite = moneyline favorite")
    say("-" * 72)
    ml = pg[pg.home_ml.notna() & pg.away_ml.notna() & (pg.home_line != 0)]
    agree = ((ml.home_line < 0) == (ml.home_ml < ml.away_ml)).mean()
    say(f"{len(ml):,} games: agree in {pct(agree)}")
    failures += agree < 0.97
    say(f"  [{'PASS' if agree >= 0.97 else 'FAIL'}]")
    say()

    say("CHECK 5: coverage")
    say("-" * 72)
    done = games[games.completed == 1]
    by_season = done.groupby("season").agg(games=("event_id", "size"), with_line=("home_line", lambda s: s.notna().mean()),
                                           books=("n_books", "median"))
    for s, r in by_season.iterrows():
        say(f"  {s - 1}-{str(s)[2:]}: {r.games:>5} games, {pct(r.with_line)} with a line, median {r.books:.0f} books")
    low = by_season[by_season.with_line < 0.95]
    failures += len(low) > 0
    say(f"  [{'PASS' if low.empty else 'FAIL'}] every season has lines for 95%+ of games")
    say()

    if len(sys.argv) > 1:
        say("CHECK 6: cross-check against an independent archive")
        say("-" * 72)
        failures += not cross_check(games, sys.argv[1])
        say()

    say("=" * 72)
    say("ALL CHECKS PASSED" if failures == 0 else f"{failures} CHECK(S) FAILED")
    (NBA_DIR / "nba_verification.txt").write_text("\n".join(lines), encoding="utf-8")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
