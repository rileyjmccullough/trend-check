"""
Trend Check NBA - download games and betting lines from ESPN's public API.

No account or key needed. Two public endpoints:
  - scoreboard (one call per day): teams, scores, dates, neutral site, game type
  - odds (one call per game): lines from every sportsbook ESPN recorded

ESPN has lines for every game from the 2012-13 season on. For each game we
use the CONSENSUS line: the median across sportsbooks (live in-game lines are
ignored). That's steadier than any single book.

The result is saved to data/nba/nba_games_raw.csv. Re-running only fetches
days that aren't saved yet (plus the last few days and the next few, whose
scores and lines may have changed), so the daily refresh is quick.

Run:  python pipeline/nba/fetch_espn.py
"""

from __future__ import annotations

import csv
import json
import statistics
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "data" / "nba"
OUT_FILE = OUT_DIR / "nba_games_raw.csv"

FIRST_DAY = date(2012, 10, 1)  # ESPN odds start with the 2012-13 season
REFRESH_BACK_DAYS = 4          # always re-check recent days (late scores, final lines)
LOOK_AHEAD_DAYS = 3            # upcoming games, for the "Today" page
WORKERS = 6                    # parallel requests; small to be polite to ESPN

SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={d}&limit=100"
ODDS = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{e}/competitions/{e}/odds?limit=100"

# The 30 ESPN team codes (anything else, like All-Star teams, is skipped).
TEAMS = {
    "ATL", "BKN", "BOS", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GS", "HOU", "IND",
    "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NO", "NY", "OKC", "ORL", "PHI", "PHX",
    "POR", "SA", "SAC", "TOR", "UTAH", "WSH",
}

FIELDS = [
    "event_id", "date", "season", "season_type", "start_utc", "neutral",
    "home", "away", "home_score", "away_score", "completed",
    "home_line", "total_line", "n_books", "home_ml", "away_ml",
]


def get_json(url: str, tries: int = 4) -> dict:
    """Fetch JSON, retrying a few times on network hiccups."""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "TrendCheck/1.0 (research)"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.load(resp)
        except Exception:  # noqa: BLE001
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1))
    return {}


def in_season(d: date) -> bool:
    """
    Skip August to late September, when there are no games. July stays in
    because COVID pushed the 2021 Finals to July 20; 2020's bubble ran
    through August and September, so that whole year is checked.
    """
    if d.year == 2020:
        return True
    return not (d.month == 8 or (d.month == 9 and d.day < 25))


def parse_day(d: date) -> list[dict]:
    """All NBA games on one day (ESPN's own US date)."""
    data = get_json(SCOREBOARD.format(d=d.strftime("%Y%m%d")))
    games = []
    for ev in data.get("events", []):
        comp = ev["competitions"][0]
        teams = {c["homeAway"]: c for c in comp["competitors"]}
        if "home" not in teams or "away" not in teams:
            continue
        home = teams["home"]["team"].get("abbreviation")
        away = teams["away"]["team"].get("abbreviation")
        season_type = ev["season"]["type"]
        if home not in TEAMS or away not in TEAMS or season_type == 1:  # skip All-Star + preseason
            continue
        completed = comp["status"]["type"].get("completed", False)
        games.append({
            "event_id": ev["id"],
            "date": d.isoformat(),
            "season": ev["season"]["year"],  # ESPN labels a season by the year it ends
            "season_type": season_type,       # 2 regular, 3 playoffs, 5 play-in
            "start_utc": ev["date"],
            "neutral": int(bool(comp.get("neutralSite"))),
            "home": home,
            "away": away,
            "home_score": teams["home"].get("score") if completed else "",
            "away_score": teams["away"].get("score") if completed else "",
            "completed": int(completed),
        })
    return games


def consensus_odds(event_id: str) -> dict:
    """Median home line and total across sportsbooks for one game."""
    data = get_json(ODDS.format(e=event_id))
    lines, totals, home_mls, away_mls = [], [], [], []
    for item in data.get("items", []):
        name = (item.get("provider") or {}).get("name", "")
        if "live" in name.lower():  # in-game lines are not pregame lines
            continue
        details = (item.get("details") or "").strip()
        home_odds = item.get("homeTeamOdds") or {}
        if details.upper() in ("EVEN", "PK", "PICK"):
            lines.append(0.0)
        elif details:
            try:
                size = abs(float(details.split()[-1]))
            except ValueError:
                size = None
            # Sign comes from WHO is favored, not from the text: home line is
            # negative when the home team is the favorite (betting notation).
            if size is not None and home_odds.get("favorite") is not None:
                lines.append(-size if home_odds["favorite"] else size)
        if item.get("overUnder"):
            totals.append(float(item["overUnder"]))
        if home_odds.get("moneyLine") and (item.get("awayTeamOdds") or {}).get("moneyLine"):
            home_mls.append(float(home_odds["moneyLine"]))
            away_mls.append(float(item["awayTeamOdds"]["moneyLine"]))

    def med(values: list[float]):
        return statistics.median(values) if values else ""

    return {
        "home_line": med(lines), "total_line": med(totals), "n_books": len(lines),
        "home_ml": med(home_mls), "away_ml": med(away_mls),
    }


def load_saved() -> dict[str, dict]:
    if not OUT_FILE.exists():
        return {}
    with OUT_FILE.open(newline="", encoding="utf-8") as f:
        return {row["event_id"]: row for row in csv.DictReader(f)}


def save(games: dict[str, dict]) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = sorted(games.values(), key=lambda g: (g["date"], g["event_id"]))
    with OUT_FILE.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in FIELDS})


def main() -> None:
    saved = load_saved()
    today = date.today()
    saved_dates = {g["date"] for g in saved.values()}
    checked_file = OUT_DIR / "checked_dates.txt"  # days already fetched (incl. empty ones)
    checked = set(checked_file.read_text().split()) if checked_file.exists() else set()

    # Which days to fetch: anything never checked, plus the recent and upcoming window.
    recent = today - timedelta(days=REFRESH_BACK_DAYS)
    days, d = [], FIRST_DAY
    while d <= today + timedelta(days=LOOK_AHEAD_DAYS):
        if in_season(d) and (d >= recent or (d.isoformat() not in checked and d.isoformat() not in saved_dates)):
            days.append(d)
        d += timedelta(days=1)
    print(f"Fetching {len(days)} days of scoreboards...", flush=True)

    def safe_day(d: date):
        """A day that fails returns None, so it isn't marked done and is retried next run."""
        try:
            return parse_day(d)
        except Exception as err:  # noqa: BLE001
            print(f"  skipped {d}: {err}")
            return None

    with ThreadPoolExecutor(WORKERS) as pool:
        day_results = list(pool.map(safe_day, days))
    fetched = [g for games in day_results if games for g in games]
    for d, games in zip(days, day_results):
        if d < recent and games is not None:
            checked.add(d.isoformat())

    # Odds: needed for new games, and re-checked for recent/upcoming ones.
    need_odds = [g for g in fetched if g["event_id"] not in saved or g["date"] >= recent.isoformat()]
    print(f"Fetching lines for {len(need_odds)} games...", flush=True)
    def safe_odds(g: dict) -> dict:
        try:
            return consensus_odds(g["event_id"])
        except Exception as err:  # noqa: BLE001
            print(f"  no odds for {g['event_id']}: {err}")
            return {"home_line": "", "total_line": "", "n_books": 0, "home_ml": "", "away_ml": ""}

    with ThreadPoolExecutor(WORKERS) as pool:
        odds = list(pool.map(safe_odds, need_odds))
    for g, o in zip(need_odds, odds):
        g.update(o)
    refreshed = {g["event_id"] for g in need_odds}
    for g in fetched:
        if g["event_id"] in saved and g["event_id"] not in refreshed:
            g.update({k: saved[g["event_id"]][k] for k in ("home_line", "total_line", "n_books", "home_ml", "away_ml")})
        saved[g["event_id"]] = g

    save(saved)
    checked_file.write_text("\n".join(sorted(checked)))
    done = sum(1 for g in saved.values() if str(g["completed"]) == "1")
    with_line = sum(1 for g in saved.values() if g.get("home_line") not in ("", None))
    print(f"Saved {len(saved):,} games ({done:,} completed, {with_line:,} with a line) to {OUT_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
