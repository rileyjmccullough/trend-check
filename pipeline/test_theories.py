"""
Trend Check - Phase 2, Part A: test 14 popular betting theories.

Each theory is written as:  which games qualify  +  which side you bet.
For every theory we report the record, win %, ROI at -110, 95% CI, p-value,
discovery seasons (1999-2015) vs test seasons (2016-now), and a verdict.

Run:  python pipeline/test_theories.py
Writes: data/theories.json (for the website) and data/theories_report.md
"""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from stats_utils import (
    BREAK_EVEN_110,
    DATA_DIR,
    DISCOVERY_LAST_SEASON,
    TEASER_LEG_BREAK_EVEN,
    load_played,
    one_side_only,
    summarize,
    verdict,
)

# ---------------------------------------------------------------------------
# The theories.
#   market: "ats" (point spread), "ou" (game total) or "teaser"
#   side:   "on" = bet the matching team, "against" = bet their opponent,
#           "under" = bet the under
#   rule:   function that takes the team-game table and returns True/False rows
# ---------------------------------------------------------------------------
THEORIES = [
    dict(id="home_dogs", name="Home underdogs", market="ats", side="on",
         bet="Bet every home underdog",
         rule=lambda t: (t.site == "H") & (t.spread > 0)),
    dict(id="off_bye", name="Teams off a bye", market="ats", side="on",
         bet="Bet teams coming off a bye week",
         rule=lambda t: t.off_bye),
    dict(id="tnf_road", name="Road teams on Thursday night", market="ats", side="against",
         bet="Bet against road teams on a short-week Thursday night",
         rule=lambda t: (t.weekday == "Thursday") & (t.kick_slot == "night")
         & (t.site == "A") & t.short_week),
    dict(id="bounce_back", name="Bounce-back after a blowout loss", market="ats", side="on",
         bet="Bet teams that lost by 14+ last week",
         rule=lambda t: t.prev_margin <= -14),
    dict(id="letdown", name="Letdown after a blowout win", market="ats", side="against",
         bet="Bet against teams that won by 21+ last week",
         rule=lambda t: t.prev_margin >= 21),
    dict(id="big_favs", name="Big favorites (-10 or more)", market="ats", side="against",
         bet="Take the points against favorites of 10+",
         rule=lambda t: t.spread <= -10),
    dict(id="div_dogs", name="Divisional underdogs", market="ats", side="on",
         bet="Bet underdogs in division games",
         rule=lambda t: t.div_game & (t.spread > 0)),
    dict(id="prime_dogs", name="Primetime underdogs", market="ats", side="on",
         bet="Bet underdogs in night games",
         rule=lambda t: t.primetime & (t.spread > 0)),
    dict(id="west_early", name="West Coast teams in 1 p.m. ET road games", market="ats",
         side="against",
         bet="Bet against Pacific teams playing early road games in the Eastern zone",
         rule=lambda t: (t.team_tz == "PT") & (t.site == "A") & (t.game_tz == "ET")
         & (t.kick_slot == "early")),
    dict(id="rest_adv", name="Rest advantage of 3+ days", market="ats", side="on",
         bet="Bet teams with 3+ more days of rest than their opponent",
         rule=lambda t: t.rest_adv >= 3),
    dict(id="revenge", name="Revenge games", market="ats", side="on",
         bet="Bet teams that lost to this opponent earlier this season",
         rule=lambda t: t.lost_prev_meeting),
    dict(id="fade_hot", name="Fade the hot team", market="ats", side="against",
         bet="Bet against teams that covered 3+ straight weeks",
         rule=lambda t: t.ats_streak >= 3),
    dict(id="wind_unders", name="Unders in windy outdoor games", market="ou", side="under",
         bet="Bet the under in outdoor games with 15+ mph wind",
         rule=lambda t: (t.roof == "outdoors") & (t.wind >= 15)),
    dict(id="wong_teasers", name="Wong teasers", market="teaser", side="on",
         bet="6-pt teaser legs: favorites -7.5 to -8.5, underdogs +1.5 to +2.5",
         rule=lambda t: t.spread.between(-8.5, -7.5) | t.spread.between(1.5, 2.5)),
]

# ---------------------------------------------------------------------------
# "Get creative" theories: referees, weather, quarterbacks, coaches, schedule.
# Each uses only what was known before kickoff (referee tendencies come from
# EARLIER seasons only).
# ---------------------------------------------------------------------------
CREATIVE = [
    dict(id="ref_overs", name="Over-leaning referees", market="ou", side="over",
         bet="Bet the over when the referee's games went over 55%+ in earlier seasons (50+ games)",
         rule=lambda t: t.ref_over_rate >= 0.55),
    dict(id="ref_unders", name="Under-leaning referees", market="ou", side="under",
         bet="Bet the under when the referee's games went over 45% or less in earlier seasons",
         rule=lambda t: t.ref_over_rate <= 0.45),
    dict(id="soft_in_cold", name="Dome & warm-weather teams in the cold", market="ats", side="against",
         bet="Bet against dome or warm-weather teams on the road outdoors at 35°F or colder",
         rule=lambda t: t.climate.isin(["dome", "warm"]) & (t.site == "A") & (t.roof == "outdoors") & (t.temp <= 35)),
    dict(id="cold_in_heat", name="Cold-weather teams in the heat", market="ats", side="against",
         bet="Bet against cold-weather road teams when it's 85°F or hotter",
         rule=lambda t: (t.climate == "cold") & (t.site == "A") & (t.temp >= 85)),
    dict(id="qb_change", name="New starting QB", market="ats", side="against",
         bet="Bet against teams starting a different QB than last game",
         rule=lambda t: t.qb_change),
    dict(id="new_coach_early", name="First-year coaches early", market="ats", side="against",
         bet="Bet against first-year head coaches in weeks 1-4",
         rule=lambda t: t.new_coach & (t.week <= 4) & ~t.is_playoff),
    dict(id="after_ot", name="After an overtime game", market="ats", side="against",
         bet="Bet against teams whose last game went to overtime",
         rule=lambda t: t.prev_ot),
    dict(id="bad_teams_late", name="Bad teams late in the season", market="ats", side="on",
         bet="Bet on teams with a sub-.400 record in weeks 13+ (the public avoids them)",
         rule=lambda t: (t.win_pct < 0.4) & (t.week >= 13) & ~t.is_playoff),
    dict(id="lookahead", name="Look-ahead spot", market="ats", side="against",
         bet="Bet against favorites of 3+ whose next game is a division game",
         rule=lambda t: (t.spread <= -3) & t.next_div & ~t.div_game & ~t.is_playoff),
    dict(id="west_at_night", name="West Coast teams at night", market="ats", side="on",
         bet="Bet on Pacific teams in night games against Eastern teams (body-clock edge)",
         rule=lambda t: (t.team_tz == "PT") & (t.opp_tz == "ET") & t.primetime),
    dict(id="denver_altitude", name="Road teams at Denver", market="ats", side="against",
         bet="Bet against road teams playing at Denver's altitude",
         rule=lambda t: t.at_altitude),
]
for theory in THEORIES:
    theory.setdefault("group", "popular")
for theory in CREATIVE:
    theory["group"] = "creative"


# Plain-English caveats from the deep dives (pipeline/deep_dives.py).
# The verdict follows the same rules for every theory; these explain the fine print.
CAVEATS = {
    "wind_unders": (
        "Looks real and makes sense (wind hurts passing and kicking, and the betting "
        "line only drops about 1 point while scoring drops about 4). But the wind "
        "number is measured DURING the game - you would be betting on a forecast, "
        "so real results would be worse. It also hit only 51% in 2016-2020, and "
        "wind data is missing for many recent games."
    ),
    "wong_teasers": (
        "The underdog legs (+1.5 to +2.5) carry it at 75.7%; the favorite legs are "
        "73.0%, below break-even. Most sportsbooks now charge -130 or worse for "
        "these teasers, which needs 75.2% per leg - so the edge is mostly gone."
    ),
    "revenge": (
        "Went from 53.4% (1999-2015) to 50.9% afterward - the classic pattern of a "
        "trend that fades once you look at new seasons."
    ),
    "soft_in_cold": (
        "One of the better creative ideas: 56% at 35°F and 54.5% over 492 games at 45°F, above "
        "break-even in both eras. But part of it is general - ALL road teams cover a bit less in "
        "the cold (cold-weather road teams: 52.2% against). Dome/warm teams add about 4 points on "
        "top. Small samples; the dome vs warm-city split flips between eras. A maybe, not proven."
    ),
    "west_at_night": (
        "There's a real theory behind it (night games happen earlier on a West Coast body clock), "
        "and the same matchups at 1 p.m. ET show nothing (50.9%), which fits. But it's only 129 "
        "games and it faded from 60.0% to 52.7%."
    ),
    "ref_overs": (
        "Referees don't predict totals: refs whose games went over 55%+ before went 50.7% "
        "afterward. Their past over rates are about what random luck spreads out over 50+ games."
    ),
    "div_dogs": (
        "The p-value is under 0.05, but 52.1% still loses money: you need 52.4% "
        "just to break even at -110. 'Statistically significant' is not the same "
        "as 'profitable'."
    ),
}


def bet_results(t: pd.DataFrame, theory: dict) -> pd.DataFrame:
    """Return the qualifying rows with a `res` column: +1 win, -1 loss, 0 push."""
    mask = theory["rule"](t).fillna(False).to_numpy(dtype=bool)
    market = theory["market"]

    if market == "ou":
        # Totals are a game-level bet: count each game once.
        rows = t[mask].drop_duplicates("game_id").copy()
        rows["res"] = -rows["ou"] if theory["side"] == "under" else rows["ou"]
        return rows

    mask = one_side_only(mask, t["mirror"].to_numpy())
    rows = t[mask].copy()
    if market == "teaser":
        rows["res"] = np.sign(rows["ats_margin"] + 6)  # add 6 points to our side
    else:
        rows["res"] = rows["ats"] if theory["side"] == "on" else -rows["ats"]
    return rows


def teaser_roi(leg_win_pct: float) -> float:
    """Expected ROI of a 2-team teaser at -120 if legs win independently."""
    return leg_win_pct**2 * (220 / 120) - 1


def evaluate(t: pd.DataFrame, theory: dict, split: int = DISCOVERY_LAST_SEASON) -> dict:
    """Stats for one theory. `split` = last discovery season (NFL default 2015)."""
    rows = bet_results(t, theory)
    is_teaser = theory["market"] == "teaser"
    null = TEASER_LEG_BREAK_EVEN if is_teaser else 0.5
    break_even = TEASER_LEG_BREAK_EVEN if is_teaser else BREAK_EVEN_110

    disc_rows = rows[rows.season <= split]
    test_rows = rows[rows.season > split]
    out = {
        "overall": summarize(rows.res, null),
        "discovery": summarize(disc_rows.res, null),
        "test": summarize(test_rows.res, null),
    }
    if is_teaser:
        for part in out.values():
            part["roi"] = teaser_roi(part["win_pct"])
    out["verdict"] = verdict(out["discovery"], out["test"], out["overall"], break_even)
    out["break_even"] = break_even

    # Win % by season, for the website's chart.
    by_season = []
    for season, grp in rows.groupby("season"):
        s = summarize(grp.res, null)
        by_season.append({"season": int(season), "w": s["w"], "l": s["l"], "p": s["p"]})
    out["by_season"] = by_season
    return out


def fmt_rec(s: dict) -> str:
    return f"{s['w']}-{s['l']}-{s['p']}"


def main() -> None:
    t = load_played()
    seasons = f"{DISCOVERY_LAST_SEASON + 1}-{int(t.season.max())}"
    results = []
    for theory in THEORIES + CREATIVE:
        r = evaluate(t, theory)
        results.append({k: theory[k] for k in ("id", "name", "market", "side", "bet", "group")}
                       | r | {"caveat": CAVEATS.get(theory["id"])})

    # Rank best to worst: verdict tier first, then overall ROI.
    tier = {"real edge": 0, "maybe": 1, "noise": 2}
    results.sort(key=lambda r: (tier[r["verdict"]], -r["overall"]["roi"]))

    # ---- console + markdown report -----------------------------------------
    md = [
        "# Popular betting theories - results",
        "",
        f"Discovery = 1999-{DISCOVERY_LAST_SEASON}, Test = {seasons}. "
        f"Break-even at -110 is {BREAK_EVEN_110:.1%}. "
        f"Teaser legs need {TEASER_LEG_BREAK_EVEN:.1%} (2-team, -120). "
        "Games where both teams fit a theory are skipped.",
        "",
        "| # | Theory | Group | Record | Win % | ROI | 95% CI | p-value | Discovery | Test | Verdict |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(results, 1):
        o, d, te = r["overall"], r["discovery"], r["test"]
        md.append(
            f"| {i} | {r['name']} | {r['group']} | {fmt_rec(o)} | {o['win_pct']:.1%} | {o['roi']:+.1%} | "
            f"{o['ci_low']:.1%}-{o['ci_high']:.1%} | {o['p_value']:.3f} | "
            f"{fmt_rec(d)} ({d['win_pct']:.1%}) | {fmt_rec(te)} ({te['win_pct']:.1%}) | "
            f"**{r['verdict'].upper()}** |"
        )
    md += ["", "Bet definitions:", ""]
    md += [f"- **{r['name']}**: {r['bet']}" for r in results]
    md += ["", "Caveats:", ""]
    md += [f"- **{r['name']}**: {r['caveat']}" for r in results if r["caveat"]]
    md += ["", f"Note: with {len(results)} theories tested, 1-2 could look 'significant' by luck alone."]
    report = "\n".join(md)
    print(report)
    (DATA_DIR / "theories_report.md").write_text(report, encoding="utf-8")

    payload = {"discovery_last_season": DISCOVERY_LAST_SEASON, "theories": results}
    (DATA_DIR / "theories.json").write_text(json.dumps(payload, indent=1), encoding="utf-8")
    print("\nWrote data/theories.json and data/theories_report.md")


if __name__ == "__main__":
    main()
