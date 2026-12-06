"""
Trend Check - Phase 1: build the dataset.

What this script does, in order:
  1. Downloads every NFL game since 1999 from nflverse.
  2. Cleans it (fixes a known kickoff-time bug, keeps the columns we need).
  3. Reshapes it to ONE ROW PER TEAM PER GAME (every game becomes two rows:
     one from the home team's point of view, one from the away team's).
  4. Adds betting features: ATS result, over/under result, rest, bye,
     primetime, time zones, last week's result, ATS streak, revenge, etc.
  5. Saves:
       data/games_clean.csv   - one row per game
       data/team_games.csv    - one row per team per game (the main table)
       data/trend_data.json   - compact version the website loads

Run it from the trend-check folder:
    python pipeline/build_data.py
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from creative import ref_prior_rates, surface_kind, win_pct_before
from forecast import nfl_forecasts

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
FIRST_SEASON = 1999
DISCOVERY_LAST_SEASON = 2015  # 1999-2015 = "discovery", 2016+ = "test"

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RAW_CSV_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"

# Home-stadium time zone for every team code nflverse uses (old codes included).
# Arizona is listed as Mountain even though it skips daylight saving time.
TEAM_TZ = {
    # Eastern
    "ATL": "ET", "BAL": "ET", "BUF": "ET", "CAR": "ET", "CIN": "ET", "CLE": "ET",
    "DET": "ET", "IND": "ET", "JAX": "ET", "MIA": "ET", "NE": "ET", "NYG": "ET",
    "NYJ": "ET", "PHI": "ET", "PIT": "ET", "TB": "ET", "WAS": "ET",
    # Central
    "CHI": "CT", "DAL": "CT", "GB": "CT", "HOU": "CT", "KC": "CT", "MIN": "CT",
    "NO": "CT", "TEN": "CT", "STL": "CT",
    # Mountain
    "DEN": "MT", "ARI": "MT",
    # Pacific
    "LA": "PT", "LAC": "PT", "LV": "PT", "OAK": "PT", "SD": "PT", "SEA": "PT", "SF": "PT",
}
TZ_OFFSET = {"ET": 0, "CT": -1, "MT": -2, "PT": -3}  # hours behind Eastern

# Teams that moved: map the old code to today's franchise code.
FRANCHISE = {"STL": "LA", "SD": "LAC", "OAK": "LV"}


# ---------------------------------------------------------------------------
# Step 1: download
# ---------------------------------------------------------------------------
def load_schedule() -> tuple[pd.DataFrame, str]:
    """Try nflreadpy first, then nfl_data_py, then the raw games.csv file."""
    try:
        import nflreadpy as nfl

        return nfl.load_schedules().to_pandas(), "nflreadpy"
    except Exception as err:  # noqa: BLE001 - we really do want any failure here
        print(f"nflreadpy failed ({err}); trying nfl_data_py...")
    try:
        import nfl_data_py as ndp

        seasons = list(range(FIRST_SEASON, date.today().year + 1))
        return ndp.import_schedules(seasons), "nfl_data_py"
    except Exception as err:  # noqa: BLE001
        print(f"nfl_data_py failed ({err}); downloading raw games.csv...")
    return pd.read_csv(RAW_CSV_URL), "nflverse/nfldata games.csv"


# ---------------------------------------------------------------------------
# Step 2: clean one-row-per-game table
# ---------------------------------------------------------------------------
def clean_games(raw: pd.DataFrame) -> pd.DataFrame:
    cols = [
        "game_id", "season", "week", "game_type", "gameday", "weekday", "gametime",
        "away_team", "home_team", "away_score", "home_score", "location",
        "result", "total", "spread_line", "total_line",
        "away_rest", "home_rest", "div_game", "roof", "temp", "wind",
        # "creative" columns
        "referee", "surface", "overtime", "away_qb_id", "home_qb_id", "away_coach", "home_coach",
    ]
    g = raw.loc[raw["season"] >= FIRST_SEASON, cols].copy()

    # DATA FIX: in 2000-2005 nflverse lists ABC night games (Monday Night
    # Football, Thursday openers, a few Saturday nights) at "09:00". They
    # actually kicked off at 9:00 p.m. Eastern. There were no 9 a.m. games
    # before the London series began in 2007, so every one of these is the bug.
    night_bug = (g["gametime"] == "09:00") & g["season"].between(2000, 2005)
    g.loc[night_bug, "gametime"] = "21:00"
    print(f"Fixed {int(night_bug.sum())} night-game kickoff times (09:00 -> 21:00).")

    # A game is "played" once it has a final score.
    g["played"] = g["result"].notna()
    g["is_playoff"] = g["game_type"] != "REG"
    g["neutral"] = g["location"] == "Neutral"

    # Weather FORECASTS for upcoming outdoor games (nflverse only has weather
    # after a game is played). Marked with weather_fc so the site can say so.
    g["weather_fc"] = False
    fc = nfl_forecasts(g)
    if len(fc):
        g = g.merge(fc.rename(columns={"temp": "fc_temp", "wind": "fc_wind"}), on="game_id", how="left")
        use = ~g["played"] & g["fc_temp"].notna()
        g.loc[use, "temp"] = g.loc[use, "fc_temp"]
        g.loc[use, "wind"] = g.loc[use, "fc_wind"]
        g.loc[use, "weather_fc"] = True
        g = g.drop(columns=["fc_temp", "fc_wind"])
        print(f"Added weather forecasts for {int(use.sum())} upcoming outdoor games.")
    return g.sort_values(["season", "gameday", "game_id"]).reset_index(drop=True)


# ---------------------------------------------------------------------------
# Step 3: one row per team per game
# ---------------------------------------------------------------------------
def team_side(g: pd.DataFrame, me: str) -> pd.DataFrame:
    """Build rows from one side's point of view. me = 'home' or 'away'."""
    op = "away" if me == "home" else "home"
    site = np.where(g["neutral"], "N", "H" if me == "home" else "A")

    # nflverse spread_line = how many points the HOME team is expected to win by
    # (positive = home favored). In betting notation the favorite gets a MINUS
    # number, so the home team's spread is -spread_line and the away team's is
    # +spread_line. (Phase 1 verification checks this against famous games.)
    spread = -g["spread_line"] if me == "home" else g["spread_line"]

    return pd.DataFrame({
        "game_id": g["game_id"],
        "season": g["season"],
        "week": g["week"],
        "game_type": g["game_type"],
        "is_playoff": g["is_playoff"],
        "date": g["gameday"],
        "weekday": g["weekday"],
        "kickoff_et": g["gametime"],
        "team": g[f"{me}_team"],
        "opp": g[f"{op}_team"],
        "site": site,
        "points_for": g[f"{me}_score"],
        "points_against": g[f"{op}_score"],
        "spread": spread,
        "total_line": g["total_line"],
        "rest": g[f"{me}_rest"],
        "opp_rest": g[f"{op}_rest"],
        "div_game": g["div_game"].astype(bool),
        "roof": g["roof"],
        "temp": g["temp"],
        "wind": g["wind"],
        "home_team": g["home_team"],
        "neutral": g["neutral"],
        "played": g["played"],
        # creative columns
        "referee": g["referee"],
        "surface": surface_kind(g["surface"]),
        "overtime": g["overtime"],
        "qb": g[f"{me}_qb_id"],
        "coach": g[f"{me}_coach"],
        "ref_over_rate": g["ref_over_rate"],
        "ref_prior_n": g["ref_prior_n"],
        "weather_fc": g["weather_fc"],
    })


def sign_result(x: pd.Series) -> pd.Series:
    """+1 / -1 / 0 for positive / negative / zero, NaN stays NaN."""
    return np.sign(x)


def ats_streak_before(results: pd.Series) -> list[float]:
    """
    ATS streak ENTERING each game (does not include the game itself).
    +3 = covered the last 3 straight; -2 = failed to cover the last 2.
    A push resets the streak to 0. Once an unplayed game appears the
    streak becomes unknown (NaN).
    """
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


def kick_slot(row_time: str | float, weekday: str) -> str | None:
    """early (<3pm ET), late (3-6pm), night (6pm+). Unknown when time missing."""
    if isinstance(row_time, str):
        if row_time < "15:00":
            return "early"
        if row_time < "18:00":
            return "late"
        return "night"
    # 1999 has no kickoff times. Monday games were all at night; others unknown.
    return "night" if weekday == "Monday" else None


def build_team_games(g: pd.DataFrame) -> pd.DataFrame:
    # Referee's over rate in EARLIER seasons only (game level, before the split).
    g = g.copy()
    g["ou_game"] = np.sign(g["total"] - g["total_line"])
    rates = ref_prior_rates(g, "referee", "ou_game")
    g["ref_over_rate"] = rates["ref_prior_rate"]
    g["ref_prior_n"] = rates["ref_prior_n"]

    t = pd.concat([team_side(g, "home"), team_side(g, "away")], ignore_index=True)

    # --- results ------------------------------------------------------------
    t["margin"] = t["points_for"] - t["points_against"]
    t["win_loss"] = sign_result(t["margin"])          # 1 win, -1 loss, 0 tie
    t["ats_margin"] = t["margin"] + t["spread"]        # beat the spread by this
    t["ats"] = sign_result(t["ats_margin"])            # 1 cover, -1 loss, 0 push
    game_total = t["points_for"] + t["points_against"]
    t["ou"] = sign_result(game_total - t["total_line"])  # 1 over, -1 under, 0 push

    # --- favorite / underdog ------------------------------------------------
    t["role"] = np.select(
        [t["spread"] < 0, t["spread"] > 0], ["fav", "dog"], default="pick"
    )

    # --- rest -----------------------------------------------------------------
    t["rest_adv"] = t["rest"] - t["opp_rest"]
    t["short_week"] = (t["rest"] <= 4) & (t["week"] > 1)

    # --- time of day / time zones -------------------------------------------
    t["kick_slot"] = [kick_slot(k, w) for k, w in zip(t["kickoff_et"], t["weekday"])]
    t["primetime"] = t["kick_slot"] == "night"
    t["team_tz"] = t["team"].map(TEAM_TZ)
    # Game time zone = home team's stadium, unless it's a neutral-site game.
    t["game_tz"] = np.where(t["neutral"], None, t["home_team"].map(TEAM_TZ))
    # Hours the team's body clock is "behind" the game clock.
    # e.g. a Pacific team playing in the Eastern zone = 3.
    t["tz_shift"] = t["game_tz"].map(TZ_OFFSET) - t["team_tz"].map(TZ_OFFSET)
    t["franchise"] = t["team"].replace(FRANCHISE)

    # --- previous game, SAME season -----------------------------------------
    t = t.sort_values(["team", "season", "date", "game_id"]).reset_index(drop=True)
    by_team = t.groupby(["team", "season"], sort=False)
    t["prev_margin"] = by_team["margin"].shift(1)
    t["prev_win_loss"] = by_team["win_loss"].shift(1)
    t["prev_ats"] = by_team["ats"].shift(1)
    prev_date = by_team["date"].shift(1)
    t["days_since_prev"] = (
        pd.to_datetime(t["date"]) - pd.to_datetime(prev_date)
    ).dt.days
    # Off a bye = 13+ days since their last game this season.
    # Exception: after 9/11 the whole league skipped a week (2001, week 2).
    # Everyone had 14 days off, so it wasn't a real bye - leave it out.
    sept_11_pause = (t["season"] == 2001) & (t["week"] == 2)
    t["off_bye"] = (t["days_since_prev"] >= 13) & ~sept_11_pause
    t["ats_streak"] = by_team["ats"].transform(ats_streak_before)

    # --- earlier meetings with this opponent, same season --------------------
    by_opp = t.groupby(["team", "season", "opp"], sort=False)
    t["met_before"] = by_opp.cumcount()  # how many times already played them
    t["prev_meeting_margin"] = by_opp["margin"].shift(1)
    t["lost_prev_meeting"] = t["prev_meeting_margin"] < 0

    t = add_creative_features(t)
    t["period"] = np.where(t["season"] <= DISCOVERY_LAST_SEASON, "discovery", "test")
    return t.sort_values(["season", "date", "game_id", "site"]).reset_index(drop=True)


# Warm-weather home cities (outdoor or not). Dome teams are detected from the data.
WARM_TEAMS = {"MIA", "TB", "JAX", "SD", "LAC", "LA", "ARI", "OAK", "LV"}


def add_creative_features(t: pd.DataFrame) -> pd.DataFrame:
    """
    The 'get creative' features. Each one uses only what was known before kickoff.
      qb_change       - starting QB differs from the team's previous game (same season)
      opp_qb_change   - same, for the opponent
      new_coach       - head coach is in his first season with this franchise
      prev_ot         - the team's previous game went to overtime
      win_pct         - team's win % entering the game (this season)
      next_div / next_prime - the team's NEXT game is a division / night game (look-ahead spot)
      climate         - 'dome' (plays home games indoors), 'warm' (warm-weather city) or 'cold'
      at_altitude     - road game at Denver
      opp_tz          - the opponent's home time zone
    """
    t = t.sort_values(["team", "season", "date", "game_id"]).reset_index(drop=True)
    by = t.groupby(["team", "season"], sort=False)

    t["qb_change"] = (t["qb"] != by["qb"].shift(1)) & by["qb"].shift(1).notna() & t["qb"].notna()
    t["prev_ot"] = by["overtime"].shift(1) == 1
    t["win_pct"] = win_pct_before(t, ["team", "season"])
    t["games_before"] = by.cumcount()
    t["next_div"] = by["div_game"].shift(-1).astype("boolean").fillna(False).astype(bool)
    t["next_prime"] = by["primetime"].shift(-1).astype("boolean").fillna(False).astype(bool)

    # New coach: this season's coach is different from the franchise's coach at
    # the end of last season (relocated teams count as the same franchise).
    last_coach = (t[~t["is_playoff"]].groupby(["franchise", "season"])["coach"].last()
                  .groupby(level=0).shift(1).rename("coach_last_season").reset_index())
    t = t.merge(last_coach, on=["franchise", "season"], how="left")
    t["new_coach"] = t["coach_last_season"].notna() & (t["coach"] != t["coach_last_season"])

    # Climate: a 'dome' team plays most home games under a roof that season.
    home = t[t["site"] == "H"]
    dome_share = home.assign(indoor=home["roof"].isin(["dome", "closed"])).groupby(["team", "season"])["indoor"].mean()
    t = t.merge(dome_share.rename("dome_share").reset_index(), on=["team", "season"], how="left")
    t["climate"] = np.where(t["dome_share"] > 0.5, "dome", np.where(t["team"].isin(WARM_TEAMS), "warm", "cold"))

    t["at_altitude"] = (t["site"] == "A") & (t["home_team"] == "DEN")
    # Opponent's QB change and time zone come from the opponent's row.
    opp = t[["game_id", "team", "qb_change", "team_tz"]].rename(
        columns={"team": "opp", "qb_change": "opp_qb_change", "team_tz": "opp_tz"})
    t = t.merge(opp, on=["game_id", "opp"], how="left")
    return t.drop(columns=["coach_last_season", "dome_share"])


# ---------------------------------------------------------------------------
# Step 5: compact JSON for the website
# ---------------------------------------------------------------------------
# Short key -> column. Short keys keep the file small for phones.
JSON_COLS = {
    "id": "game_id", "s": "season", "w": "week", "gt": "game_type", "d": "date",
    "wd": "weekday", "k": "kickoff_et", "t": "team", "o": "opp", "site": "site",
    "pf": "points_for", "pa": "points_against", "sp": "spread", "tl": "total_line",
    "ats": "ats", "ou": "ou", "r": "rest", "or": "opp_rest", "bye": "off_bye",
    "pt": "primetime", "div": "div_game", "roof": "roof", "tmp": "temp",
    "wnd": "wind", "tz": "team_tz", "tzs": "tz_shift", "ks": "kick_slot",
    "pm": "prev_margin", "pwl": "prev_win_loss", "pats": "prev_ats",
    "stk": "ats_streak", "met": "met_before", "pmm": "prev_meeting_margin",
    # creative features
    "rof": "ref_over_rate", "surf": "surface", "qbc": "qb_change", "oqbc": "opp_qb_change",
    "nc": "new_coach", "pot": "prev_ot", "wp": "win_pct", "gb": "games_before",
    "nd": "next_div", "np": "next_prime", "clim": "climate", "alt": "at_altitude", "otz": "opp_tz",
    "wfc": "weather_fc",
}


def to_json_value(v):
    """Make a value JSON-friendly: NaN -> null, floats like 3.0 -> 3, bools -> 0/1."""
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    if isinstance(v, (bool, np.bool_)):
        return int(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        # 3 decimals: enough for spreads (x.5) AND for rates like a 0.385 win %
        return int(v) if float(v).is_integer() else round(float(v), 3)
    return v


def write_json(t: pd.DataFrame, source: str, path: Path) -> None:
    columns = {}
    for short, col in JSON_COLS.items():
        series = t[col].astype(object).where(t[col].notna(), None)
        columns[short] = [to_json_value(v) for v in series]
    played = t[t["played"]]
    payload = {
        "meta": {
            "generated": date.today().isoformat(),
            "source": source,
            "first_season": FIRST_SEASON,
            "last_season": int(t["season"].max()),
            "discovery_last_season": DISCOVERY_LAST_SEASON,
            "last_played_date": str(played["date"].max()),
            "rows": len(t),
        },
        "cols": columns,
    }
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    DATA_DIR.mkdir(exist_ok=True)
    raw, source = load_schedule()
    print(f"Loaded {len(raw):,} games from {source}.")

    games = clean_games(raw)
    games.to_csv(DATA_DIR / "games_clean.csv", index=False)

    team_games = build_team_games(games)
    team_games.to_csv(DATA_DIR / "team_games.csv", index=False)
    write_json(team_games, source, DATA_DIR / "trend_data.json")

    n_played = int(games["played"].sum())
    print(f"Games: {len(games):,} ({n_played:,} played, {len(games) - n_played} upcoming)")
    print(f"Team-game rows: {len(team_games):,}")
    size_kb = (DATA_DIR / "trend_data.json").stat().st_size / 1024
    print(f"Wrote data/games_clean.csv, data/team_games.csv, data/trend_data.json ({size_kb:,.0f} KB)")


if __name__ == "__main__":
    main()
