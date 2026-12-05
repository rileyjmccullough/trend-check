"""
Trend Check NBA - test popular theories and run the Trend Scanner.

Uses exactly the same math as the NFL version (pipeline/test_theories.py and
pipeline/trend_scanner.py), with NBA theories and NBA filters.
  Discovery seasons: 2012-13 to 2018-19.  Test seasons: 2019-20 to now.

Run:  python pipeline/nba/analyze_nba.py
Writes data/nba/theories.json, theories_report.md, scanner.json, scanner_report.md
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))  # so we can import the shared NFL modules

from stats_utils import BREAK_EVEN_110, load_played  # noqa: E402
from test_theories import evaluate, fmt_rec  # noqa: E402
import trend_scanner  # noqa: E402

ROOT = HERE.parents[1]
NBA_DIR = ROOT / "data" / "nba"
SPLIT = 2019  # last discovery season (2018-19)


def season_label(end_year: int) -> str:
    return f"{end_year - 1}-{str(end_year)[2:]}"


# ---------------------------------------------------------------------------
# 14 popular NBA betting theories (same format as the NFL file)
# ---------------------------------------------------------------------------
THEORIES = [
    dict(id="home_dogs", name="Home underdogs", market="ats", side="on",
         bet="Bet every home underdog",
         rule=lambda t: (t.site == "H") & (t.spread > 0)),
    dict(id="road_b2b", name="Road teams on a back-to-back", market="ats", side="against",
         bet="Bet against road teams playing the second night of a back-to-back",
         rule=lambda t: (t.site == "A") & t.b2b),
    dict(id="rested_vs_b2b", name="Rested team vs a back-to-back", market="ats", side="on",
         bet="Bet teams with a day off when the opponent played last night",
         rule=lambda t: t.opp_b2b & ~t.b2b),
    dict(id="three_in_four", name="3rd game in 4 nights", market="ats", side="against",
         bet="Bet against teams playing their 3rd game in 4 nights",
         rule=lambda t: t.three_in_four),
    dict(id="bounce_back", name="Bounce-back after a blowout loss", market="ats", side="on",
         bet="Bet teams that lost their last game by 20+",
         rule=lambda t: t.prev_margin <= -20),
    dict(id="letdown", name="Letdown after a blowout win", market="ats", side="against",
         bet="Bet against teams that won their last game by 20+",
         rule=lambda t: t.prev_margin >= 20),
    dict(id="big_favs", name="Big favorites (-10 or more)", market="ats", side="against",
         bet="Take the points against favorites of 10+",
         rule=lambda t: t.spread <= -10),
    dict(id="zig_zag", name="Playoff zig-zag", market="ats", side="on",
         bet="In the playoffs, bet the team that lost the previous game of the series",
         rule=lambda t: (t.game_type == "POST") & (t.series_game >= 2) & (t.prev_margin < 0)),
    dict(id="playoff_unders", name="Playoff unders", market="ou", side="under",
         bet="Bet the under in every playoff game",
         rule=lambda t: t.game_type == "POST"),
    dict(id="altitude", name="Road teams at altitude", market="ats", side="against",
         bet="Bet against road teams playing at Denver or Utah",
         rule=lambda t: t.at_altitude),
    dict(id="home_after_trip", name="First home game after a long road trip", market="ats", side="against",
         bet="Bet against teams in their first home game after 4+ straight road games",
         rule=lambda t: t.home_after_trip),
    dict(id="long_road_trip", name="Late in a long road trip", market="ats", side="against",
         bet="Bet against teams on their 5th+ straight road game",
         rule=lambda t: t.road_trip_game >= 5),
    dict(id="revenge", name="Revenge games", market="ats", side="on",
         bet="Bet teams that lost to this opponent earlier this season",
         rule=lambda t: t.prev_meeting_margin < 0),
    dict(id="fade_hot", name="Fade the hot team", market="ats", side="against",
         bet="Bet against teams that covered 4+ straight games",
         rule=lambda t: t.ats_streak >= 4),
]

# Plain-English caveats from the deep dives (pipeline/nba/deep_dives_nba.py).
CAVEATS: dict[str, str] = {
    "home_after_trip": (
        "The only NBA theory that isn't plain noise, and it's thin: overall it sits right at the 52.4% "
        "break-even, it went 49.4% from 2016-17 to 2018-19, and changing '4+ road games' to 3+ drops "
        "it to 51.1%. Treat it as a maybe, not an edge."
    ),
    "road_b2b": (
        "Fatigue is real: teams on a back-to-back win only 44.6% of games. But the betting line "
        "already gives them about 2.3 extra points, so they cover exactly 50.0%. The market prices it in."
    ),
    "rested_vs_b2b": (
        "The other side of the same coin: the rested team's advantage is already in the spread, "
        "so this lands at a coin flip (50.0%)."
    ),
    "revenge": (
        "The p-value is close to 0.05 only because there are almost 12,000 games. 50.9% still loses "
        "money at -110. Even a 'statistically significant' result isn't the same as a profitable one."
    ),
    "playoff_unders": (
        "A popular one, but playoff totals are set as sharply as regular-season ones: 50.4% in "
        "the discovery seasons and 52.0% since."
    ),
}


# ---------------------------------------------------------------------------
# Trend Scanner filters for the NBA
# ---------------------------------------------------------------------------
FAMILIES = {
    "site": {"home": lambda t: t.site == "H", "away": lambda t: t.site == "A"},
    "role": {"favorite": lambda t: t.spread < 0, "underdog": lambda t: t.spread > 0},
    "spread_size": {
        "spread 0-3": lambda t: t.spread.abs() <= 3,
        "spread 3.5-6.5": lambda t: t.spread.abs().between(3.5, 6.5),
        "spread 7-9.5": lambda t: t.spread.abs().between(7, 9.5),
        "spread 10+": lambda t: t.spread.abs() >= 10,
    },
    "matchup": {
        "division game": lambda t: t.div_game,
        "conference game": lambda t: t.conf_game,
        "other-conference game": lambda t: ~t.conf_game,
    },
    "own_rest": {
        "back-to-back": lambda t: t.b2b,
        "3rd game in 4 nights": lambda t: t.three_in_four,
        "2+ days rest": lambda t: t.rest >= 2,
    },
    "opp_rest": {
        "opponent on back-to-back": lambda t: t.opp_b2b,
        "rest edge 1+ day": lambda t: t.rest_adv >= 1,
        "rest deficit 1+ day": lambda t: t.rest_adv <= -1,
    },
    "travel": {
        "body clock 2+ hrs behind": lambda t: t.tz_shift >= 2,
        "body clock 2+ hrs ahead": lambda t: t.tz_shift <= -2,
        "at altitude": lambda t: t.at_altitude,
    },
    "road_trip": {
        "3rd+ straight road game": lambda t: t.road_trip_game >= 3,
        "home after 4+ road games": lambda t: t.home_after_trip,
    },
    "last_game": {
        "won last game": lambda t: t.prev_win_loss == 1,
        "lost last game": lambda t: t.prev_win_loss == -1,
        "lost last by 15+": lambda t: t.prev_margin <= -15,
        "won last by 15+": lambda t: t.prev_margin >= 15,
        "lost last by 1-5": lambda t: t.prev_margin.between(-5, -1),
        "won last by 1-5": lambda t: t.prev_margin.between(1, 5),
    },
    "last_ats": {
        "covered last game": lambda t: t.prev_ats == 1,
        "failed to cover last game": lambda t: t.prev_ats == -1,
    },
    "ats_streak": {
        "covered 3+ straight": lambda t: t.ats_streak >= 3,
        "failed to cover 3+ straight": lambda t: t.ats_streak <= -3,
    },
    "su_streak": {
        "won 3+ straight": lambda t: t.su_streak >= 3,
        "lost 3+ straight": lambda t: t.su_streak <= -3,
    },
    "rematch": {
        "lost last meeting": lambda t: t.prev_meeting_margin < 0,
        "won last meeting": lambda t: t.prev_meeting_margin > 0,
    },
    "season_phase": {
        "games 1-20": lambda t: (t.game_num <= 20) & (t.game_type == "REG"),
        "games 21-60": lambda t: t.game_num.between(21, 60) & (t.game_type == "REG"),
        "games 61+": lambda t: (t.game_num >= 61) & (t.game_type == "REG"),
        "playoffs": lambda t: t.game_type == "POST",
    },
    "tip_time": {
        "matinee (before 5 pm ET)": lambda t: t.tip_et < "17:00",
        "late tip (10 pm ET+)": lambda t: t.tip_et >= "22:00",
    },
}


def main() -> None:
    t = load_played(NBA_DIR / "nba_team_games.csv")
    last = int(t.season.max())
    disc_label = f"{season_label(2013)} to {season_label(SPLIT)}"
    test_label = f"{season_label(SPLIT + 1)} to {season_label(last)}"

    # ---- popular theories -------------------------------------------------
    results = []
    for theory in THEORIES:
        r = evaluate(t, theory, SPLIT)
        results.append({k: theory[k] for k in ("id", "name", "market", "side", "bet")}
                       | r | {"caveat": CAVEATS.get(theory["id"])})
    tier = {"real edge": 0, "maybe": 1, "noise": 2}
    results.sort(key=lambda r: (tier[r["verdict"]], -r["overall"]["roi"]))

    md = [
        "# NBA popular betting theories - results", "",
        f"Discovery = {disc_label}, Test = {test_label}. Break-even at -110 is {BREAK_EVEN_110:.1%}.", "",
        "| # | Theory | Record | Win % | ROI | p-value | Discovery | Test | Verdict |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(results, 1):
        o, d, te = r["overall"], r["discovery"], r["test"]
        md.append(f"| {i} | {r['name']} | {fmt_rec(o)} | {o['win_pct']:.1%} | {o['roi']:+.1%} | {o['p_value']:.3f} | "
                  f"{fmt_rec(d)} ({d['win_pct']:.1%}) | {fmt_rec(te)} ({te['win_pct']:.1%}) | **{r['verdict'].upper()}** |")
    md += ["", "Bet definitions:", ""] + [f"- **{r['name']}**: {r['bet']}" for r in results]
    report = "\n".join(md)
    print(report)
    (NBA_DIR / "theories_report.md").write_text(report, encoding="utf-8")
    payload = {"discovery_last_season": SPLIT, "theories": results}
    (NBA_DIR / "theories.json").write_text(json.dumps(payload, indent=1), encoding="utf-8")

    # ---- scanner ------------------------------------------------------------
    print()
    trend_scanner.run(t, FAMILIES, SPLIT, NBA_DIR, disc_label, test_label, exclude_word=None)


if __name__ == "__main__":
    main()
