"""
Trend Check NBA - build the dataset (the NBA version of pipeline/build_data.py).

Reads data/nba/nba_games_raw.csv (from fetch_espn.py), reshapes it to ONE ROW
PER TEAM PER GAME and adds NBA betting features:
  ATS / over-under results, favorite/underdog, rest days, back-to-backs,
  3 games in 4 nights, rest advantage, road-trip length, first home game after
  a long trip, altitude (at Denver / Utah), time-zone travel, last game's
  result, ATS streak, earlier meetings (revenge), playoff series info.

Writes:
  data/nba/nba_team_games.csv   - one row per team per game
  data/nba/nba_trend_data.json  - compact version the website loads

Run:  python pipeline/nba/build_nba.py
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from creative import ref_prior_rates, win_pct_before  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
NBA_DIR = ROOT / "data" / "nba"
# Seasons are labeled by the year they END (2019 = the 2018-19 season).
DISCOVERY_LAST_SEASON = 2019  # 2012-13 .. 2018-19 = discovery; 2019-20 on = test

# Conference / division (unchanged since 2004) and home time zone, ESPN team codes.
TEAM_INFO = {
    # East - Atlantic
    "BOS": ("E", "Atlantic", "ET"), "BKN": ("E", "Atlantic", "ET"), "NY": ("E", "Atlantic", "ET"),
    "PHI": ("E", "Atlantic", "ET"), "TOR": ("E", "Atlantic", "ET"),
    # East - Central
    "CHI": ("E", "Central", "CT"), "CLE": ("E", "Central", "ET"), "DET": ("E", "Central", "ET"),
    "IND": ("E", "Central", "ET"), "MIL": ("E", "Central", "CT"),
    # East - Southeast
    "ATL": ("E", "Southeast", "ET"), "CHA": ("E", "Southeast", "ET"), "MIA": ("E", "Southeast", "ET"),
    "ORL": ("E", "Southeast", "ET"), "WSH": ("E", "Southeast", "ET"),
    # West - Northwest
    "DEN": ("W", "Northwest", "MT"), "MIN": ("W", "Northwest", "CT"), "OKC": ("W", "Northwest", "CT"),
    "POR": ("W", "Northwest", "PT"), "UTAH": ("W", "Northwest", "MT"),
    # West - Pacific (Phoenix is Arizona: listed as Mountain)
    "GS": ("W", "Pacific", "PT"), "LAC": ("W", "Pacific", "PT"), "LAL": ("W", "Pacific", "PT"),
    "PHX": ("W", "Pacific", "MT"), "SAC": ("W", "Pacific", "PT"),
    # West - Southwest
    "DAL": ("W", "Southwest", "CT"), "HOU": ("W", "Southwest", "CT"), "MEM": ("W", "Southwest", "CT"),
    "NO": ("W", "Southwest", "CT"), "SA": ("W", "Southwest", "CT"),
}
TZ_OFFSET = {"ET": 0, "CT": -1, "MT": -2, "PT": -3}
ALTITUDE_HOMES = {"DEN", "UTAH"}  # mile-high arenas
GAME_TYPE = {2: "REG", 3: "POST", 5: "PLAYIN"}


def load_games() -> pd.DataFrame:
    g = pd.read_csv(NBA_DIR / "nba_games_raw.csv", dtype={"event_id": str})
    g = g[g["home"].isin(TEAM_INFO) & g["away"].isin(TEAM_INFO)].copy()
    g["game_type"] = g["season_type"].map(GAME_TYPE).fillna("REG")
    g["played"] = (g["completed"] == 1) & g["home_score"].notna()
    # Drop old games that never finished: postponed or canceled (e.g. Nov 2012
    # Knicks-Nets, moved for Hurricane Sandy). The rescheduled game has its own row.
    stale = ~g["played"] & (pd.to_datetime(g["date"]) < pd.Timestamp(date.today()) - pd.Timedelta(days=2))
    if stale.any():
        print(f"Dropped {int(stale.sum())} old games with no final score (postponed or canceled).")
    g = g[~stale]

    # Creative details (referees, national TV, overtime) from fetch_details.py.
    details = NBA_DIR / "nba_game_details.csv"
    if details.exists():
        d = pd.read_csv(details, dtype={"event_id": str, "officials": str, "crew_chief": str, "networks": str})
        g = g.merge(d, on="event_id", how="left")
    else:
        print("Note: no nba_game_details.csv yet - referee/TV/overtime features will be blank.")
        g["crew_chief"], g["national_tv"], g["overtime"] = np.nan, np.nan, np.nan
    # Crew chief's tendencies in EARLIER seasons only (no peeking at the season tested).
    g["ou_game"] = np.sign(g["home_score"] + g["away_score"] - g["total_line"])
    g["home_ats_game"] = np.sign(g["home_score"] - g["away_score"] + g["home_line"])
    g = g.reset_index(drop=True)
    over = ref_prior_rates(g, "crew_chief", "ou_game", min_games=100)
    home = ref_prior_rates(g, "crew_chief", "home_ats_game", min_games=100)
    g["ref_over_rate"] = over["ref_prior_rate"]
    g["ref_home_rate"] = home["ref_prior_rate"]

    # Kickoff ("tip") time in US Eastern, from ESPN's UTC timestamp.
    start = pd.to_datetime(g["start_utc"], utc=True).dt.tz_convert("America/New_York")
    g["tip_et"] = start.dt.strftime("%H:%M")
    g["weekday"] = pd.to_datetime(g["date"]).dt.day_name()
    return g.sort_values(["date", "event_id"]).reset_index(drop=True)


def team_side(g: pd.DataFrame, me: str) -> pd.DataFrame:
    op = "away" if me == "home" else "home"
    # home_line is the HOME team's line in betting notation (negative = favored).
    spread = g["home_line"] if me == "home" else -g["home_line"]
    site = np.where(g["neutral"] == 1, "N", "H" if me == "home" else "A")
    return pd.DataFrame({
        "game_id": g["event_id"], "season": g["season"], "game_type": g["game_type"],
        "date": g["date"], "weekday": g["weekday"], "tip_et": g["tip_et"],
        "team": g[me], "opp": g[op], "home_team": g["home"], "site": site,
        "points_for": g[f"{me}_score"], "points_against": g[f"{op}_score"],
        "spread": spread, "total_line": g["total_line"], "n_books": g["n_books"],
        "played": g["played"],
        # creative, game level
        "national_tv": g["national_tv"] == 1, "overtime": g["overtime"],
        "ref_over_rate": g["ref_over_rate"],
        # Crew chief's home-cover rate, seen from THIS team: home teams get it as
        # is; road teams get the flip (a home-leaning ref is bad for the road team).
        "ref_side_rate": g["ref_home_rate"] if me == "home" else 1 - g["ref_home_rate"],
    })


def streak_before(results: pd.Series) -> list[float]:
    """ATS streak entering each game (+3 = covered 3 straight). Push resets; unknown after an unplayed game."""
    out, s = [], 0.0
    for v in results:
        out.append(s)
        if pd.isna(v) or pd.isna(s):
            s = np.nan
        elif v == 1:
            s = s + 1 if s > 0 else 1
        elif v == -1:
            s = s - 1 if s < 0 else -1
        else:
            s = 0
    return out


def run_length(flags: pd.Series) -> list[int]:
    """How many games in a row (ending with this one) have flag True. 0 if this one is False."""
    out, n = [], 0
    for f in flags:
        n = n + 1 if f else 0
        out.append(n)
    return out


def build(g: pd.DataFrame) -> pd.DataFrame:
    t = pd.concat([team_side(g, "home"), team_side(g, "away")], ignore_index=True)

    # --- results -------------------------------------------------------------
    t["margin"] = t["points_for"] - t["points_against"]
    t["win_loss"] = np.sign(t["margin"])
    t["ats_margin"] = t["margin"] + t["spread"]
    t["ats"] = np.sign(t["ats_margin"])
    t["ou"] = np.sign(t["points_for"] + t["points_against"] - t["total_line"])
    t["role"] = np.select([t["spread"] < 0, t["spread"] > 0], ["fav", "dog"], default="pick")

    # --- teams, conferences, time zones, altitude -----------------------------
    info = {k: v for k, v in TEAM_INFO.items()}
    t["conf"] = t["team"].map(lambda x: info[x][0])
    t["div_game"] = t["team"].map(lambda x: info[x][1]) == t["opp"].map(lambda x: info[x][1])
    t["conf_game"] = t["conf"] == t["opp"].map(lambda x: info[x][0])
    t["team_tz"] = t["team"].map(lambda x: info[x][2])
    game_tz = t["home_team"].map(lambda x: info[x][2]).where(t["site"] != "N")
    t["tz_shift"] = game_tz.map(TZ_OFFSET) - t["team_tz"].map(TZ_OFFSET)
    t["at_altitude"] = (t["site"] == "A") & t["home_team"].isin(ALTITUDE_HOMES)

    # --- schedule features (per team, per season) -----------------------------
    t = t.sort_values(["team", "season", "date", "game_id"]).reset_index(drop=True)
    d = pd.to_datetime(t["date"])
    by = t.groupby(["team", "season"], sort=False)
    t["game_num"] = by.cumcount() + 1  # this team's Nth game of the season (all game types)
    prev_d = by["date"].shift(1)
    t["days_since_prev"] = (d - pd.to_datetime(prev_d)).dt.days
    t["rest"] = t["days_since_prev"] - 1  # 0 = back-to-back
    t["b2b"] = t["days_since_prev"] == 1
    two_back = pd.to_datetime(by["date"].shift(2))
    t["three_in_four"] = (d - two_back).dt.days <= 3  # 3rd game in 4 nights
    t["is_away"] = t["site"] == "A"
    t["road_trip_game"] = by["is_away"].transform(run_length)  # 3 = 3rd straight road game
    prev_trip = by["road_trip_game"].shift(1)
    t["home_after_trip"] = (t["site"] == "H") & (prev_trip >= 4)  # first home game after 4+ on the road

    t["prev_margin"] = by["margin"].shift(1)
    t["prev_win_loss"] = by["win_loss"].shift(1)
    t["prev_ats"] = by["ats"].shift(1)
    t["ats_streak"] = by["ats"].transform(streak_before)
    # Winning / losing streak (straight up) entering the game.
    t["su_streak"] = by["win_loss"].transform(streak_before)

    by_opp = t.groupby(["team", "season", "opp"], sort=False)
    t["met_before"] = by_opp.cumcount()
    t["prev_meeting_margin"] = by_opp["margin"].shift(1)
    # Playoff series: game number within the series vs this opponent.
    is_post = t["game_type"] == "POST"
    t["series_game"] = np.where(is_post, t.groupby(["team", "season", "opp", "game_type"]).cumcount() + 1, np.nan)

    # Opponent's rest and the rest advantage need the opponent's row.
    opp_rows = t[["game_id", "team", "rest", "b2b"]].rename(
        columns={"team": "opp", "rest": "opp_rest", "b2b": "opp_b2b"})
    t = t.merge(opp_rows, on=["game_id", "opp"], how="left")
    t["rest_adv"] = t["rest"] - t["opp_rest"]

    # --- creative, team level ----------------------------------------------------
    t = t.sort_values(["team", "season", "date", "game_id"]).reset_index(drop=True)
    by = t.groupby(["team", "season"], sort=False)
    t["prev_ot"] = by["overtime"].shift(1) == 1
    t["win_pct"] = win_pct_before(t, ["team", "season"])
    # Regular-season games left (known only for finished seasons; the current
    # season's full schedule isn't in the data).
    reg = t["game_type"] == "REG"
    last_season = t["season"].max()
    reg_total = t[reg].groupby(["team", "season"])["game_num"].transform("max")
    t["reg_games_left"] = np.where(reg & (t["season"] < last_season), reg_total - t["game_num"], np.nan)

    t["period"] = np.where(t["season"] <= DISCOVERY_LAST_SEASON, "discovery", "test")
    return t.sort_values(["date", "game_id", "site"]).reset_index(drop=True)


# Short JSON keys. Many match the NFL file so the website can share code.
JSON_COLS = {
    "id": "game_id", "s": "season", "gt": "game_type", "d": "date", "wd": "weekday",
    "k": "tip_et", "t": "team", "o": "opp", "site": "site", "pf": "points_for",
    "pa": "points_against", "sp": "spread", "tl": "total_line", "ats": "ats", "ou": "ou",
    "r": "rest", "or": "opp_rest", "b2b": "b2b", "ob2b": "opp_b2b", "t34": "three_in_four",
    "div": "div_game", "conf": "conf_game", "tz": "team_tz", "tzs": "tz_shift",
    "alt": "at_altitude", "rtg": "road_trip_game", "hat": "home_after_trip", "gn": "game_num",
    "pm": "prev_margin", "pwl": "prev_win_loss", "pats": "prev_ats", "stk": "ats_streak",
    "sus": "su_streak", "met": "met_before", "pmm": "prev_meeting_margin", "sg": "series_game",
    # creative features
    "ntv": "national_tv", "pot": "prev_ot", "wp": "win_pct", "gl": "reg_games_left",
    "rof": "ref_over_rate", "rsr": "ref_side_rate",
}


def to_json_value(v):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    if isinstance(v, (bool, np.bool_)):
        return int(v)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, (float, np.floating)):
        # 3 decimals: enough for spreads (x.5) AND for rates like a 0.385 win %
        return int(v) if float(v).is_integer() else round(float(v), 3)
    return v


def write_json(t: pd.DataFrame, path: Path) -> None:
    cols = {}
    for short, col in JSON_COLS.items():
        s = t[col].astype(object).where(t[col].notna(), None)
        cols[short] = [to_json_value(v) for v in s]
    played = t[t["played"]]
    payload = {
        "meta": {
            "sport": "nba", "generated": date.today().isoformat(), "source": "ESPN public API",
            "first_season": int(t["season"].min()), "last_season": int(t["season"].max()),
            "discovery_last_season": DISCOVERY_LAST_SEASON,
            "last_played_date": str(played["date"].max()), "rows": len(t),
        },
        "cols": cols,
    }
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    g = load_games()
    missing = g["played"] & g["home_line"].isna()
    if missing.any():
        print(f"Note: {int(missing.sum())} played games have no line and are left out of betting stats.")
    t = build(g)
    t.to_csv(NBA_DIR / "nba_team_games.csv", index=False)
    write_json(t, NBA_DIR / "nba_trend_data.json")
    kb = (NBA_DIR / "nba_trend_data.json").stat().st_size / 1024
    print(f"NBA games: {len(g):,} ({int(g['played'].sum()):,} played). Team-game rows: {len(t):,}. JSON {kb:,.0f} KB")


if __name__ == "__main__":
    sys.exit(main())
