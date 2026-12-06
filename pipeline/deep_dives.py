"""
Trend Check - Phase 2 deep dives: digging into results that look too good.

Run after test_theories.py and trend_scanner.py:
    python pipeline/deep_dives.py
Writes data/deep_dives.md
"""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from stats_utils import BREAK_EVEN_110, DATA_DIR, DISCOVERY_LAST_SEASON, load_played, summarize

out: list[str] = []


def say(text: str = "") -> None:
    print(text)
    out.append(text)


def rec(res) -> str:
    s = summarize(res)
    return f"{s['w']}-{s['l']}-{s['p']} ({s['win_pct']:.1%}, n={s['n']})"


def main() -> None:
    t = load_played()
    games = t.drop_duplicates("game_id").copy()
    games["actual_total"] = games.points_for + games.points_against
    games["under_res"] = -games.ou
    outdoor = games[(games.roof == "outdoors") & games.wind.notna()]

    # ------------------------------------------------------------------ 1
    say("# Deep dives")
    say()
    say("## 1. Windy unders: does it hold up under scrutiny?")
    say()
    say("Under record by wind speed (outdoor games):")
    say()
    say("| Wind (mph) | Under record | Avg total line | Avg points scored | Points vs line |")
    say("|---|---|---|---|---|")
    bins = [(0, 5), (5, 10), (10, 15), (15, 20), (20, 99)]
    for lo, hi in bins:
        g = outdoor[(outdoor.wind >= lo) & (outdoor.wind < hi)]
        say(f"| {lo}-{hi if hi < 99 else '+'} | {rec(g.under_res)} | {g.total_line.mean():.1f} | "
            f"{g.actual_total.mean():.1f} | {(g.actual_total - g.total_line).mean():+.1f} |")
    say()
    windy = outdoor[outdoor.wind >= 15]
    say("Windy (15+) unders by era:")
    for name, lo, hi in (("1999-2007", 1999, 2007), ("2008-2015", 2008, 2015),
                         ("2016-2020", 2016, 2020), ("2021-now", 2021, 2100)):
        g = windy[windy.season.between(lo, hi)]
        say(f"- {name}: {rec(g.under_res)}")
    say()
    say("Wind data by season (share of outdoor games missing wind / count of 15+ games):")
    w = games[games.roof == "outdoors"].groupby("season").agg(
        missing=("wind", lambda s: s.isna().mean()), windy=("wind", lambda s: (s >= 15).sum()))
    say("- " + ", ".join(f"{s}: {r.missing:.0%}/{int(r.windy)}" for s, r in w.iterrows()))
    say()

    # ------------------------------------------------------------------ 2
    say("## 2. Wong teasers: legs by type and era")
    say()
    legs = t[t.spread.between(-8.5, -7.5) | t.spread.between(1.5, 2.5)].copy()
    legs = legs[~legs.row.isin(legs.mirror)]  # (never both sides, but be safe)
    legs["res"] = np.sign(legs.ats_margin + 6)
    for label, m in (("Favorites -7.5 to -8.5 -> -1.5 to -2.5", legs.spread < 0),
                     ("Underdogs +1.5 to +2.5 -> +7.5 to +8.5", legs.spread > 0)):
        g = legs[m]
        say(f"- {label}: all {rec(g.res)}; discovery {rec(g[g.season <= DISCOVERY_LAST_SEASON].res)}; "
            f"test {rec(g[g.season > DISCOVERY_LAST_SEASON].res)}")
    say(f"- Break-even per leg: 2-team at -120 = 73.9%; at -130 = {np.sqrt(130 / 230):.1%}; "
        f"at -140 = {np.sqrt(140 / 240):.1%}")
    say()

    # ------------------------------------------------------------------ 3
    say("## 3. Scanner #1: away teams that won by 1-7 last week, in 15+ mph wind")
    say()
    m = (t.site == "A") & t.prev_margin.between(1, 7) & (t.wind >= 15)
    g = t[m & ~m.to_numpy()[t.mirror.to_numpy()]]
    say(f"- Discovery {rec(g[g.season <= DISCOVERY_LAST_SEASON].ats)}, test {rec(g[g.season > DISCOVERY_LAST_SEASON].ats)}")
    say("- Same idea with the pieces loosened:")
    for label, mm in (
        ("away + wind 15+", (t.site == "A") & (t.wind >= 15)),
        ("away + won last week + wind 15+", (t.site == "A") & (t.prev_win_loss == 1) & (t.wind >= 15)),
        ("away + won by 1-7 last week (any weather)", (t.site == "A") & t.prev_margin.between(1, 7)),
    ):
        gg = t[mm & ~mm.to_numpy()[t.mirror.to_numpy()]]
        say(f"  - {label}: {rec(gg.ats)}")
    say()

    # ------------------------------------------------------------------ 4
    say("## 4. Scanner #2: road teams in division games, weeks 5-12")
    say()
    for label, mm in (
        ("weeks 1-4", (t.week <= 4) & ~t.is_playoff),
        ("weeks 5-12", t.week.between(5, 12) & ~t.is_playoff),
        ("weeks 13+", (t.week >= 13) & ~t.is_playoff),
        ("whole regular season", ~t.is_playoff),
    ):
        g = t[(t.site == "A") & t.div_game & mm]
        say(f"- Road division teams, {label}: discovery {rec(g[g.season <= DISCOVERY_LAST_SEASON].ats)}, "
            f"test {rec(g[g.season > DISCOVERY_LAST_SEASON].ats)}")
    say()

    # ------------------------------------------------------------------ 5
    say("## 5. Did 'looks amazing' trends beat random ones in the test seasons?")
    say()
    from trend_scanner import scan

    df = scan(t)
    has_wind = df.name.str.contains("wind")
    for label, sub in (("all trends", df), ("without any wind filter", df[~has_wind]),
                       ("ONLY trends with a wind filter", df[has_wind])):
        amazing = sub[(sub.dPct >= 0.55) & (sub.dP_value < 0.05)]
        held = (amazing.tPct > BREAK_EVEN_110).mean()
        base = (sub.tPct > BREAK_EVEN_110).mean()
        say(f"- {label}: {len(amazing)} looked amazing, {held:.0%} profitable afterward "
            f"(vs {base:.0%} of all trends in this group); avg test win% {amazing.tPct.mean():.1%}")

    # ------------------------------------------------------------------ 6
    say()
    say("## 6. Creative: dome & warm-weather teams in the cold")
    say()
    mirror = t.mirror.to_numpy()

    def fade(label, m):
        m = m.fillna(False).to_numpy(dtype=bool)
        g = t[m & ~m[mirror]]
        d, te = g[g.season <= DISCOVERY_LAST_SEASON], g[g.season > DISCOVERY_LAST_SEASON]
        say(f"- Bet against {label}: all {rec(-g.ats)}; discovery {rec(-d.ats)}; test {rec(-te.ats)}")

    road_cold = (t.site == "A") & (t.roof == "outdoors")
    soft = t.climate.isin(["dome", "warm"])
    for temp in (25, 35, 45):
        fade(f"dome/warm road teams at {temp}°F or colder", soft & road_cold & (t.temp <= temp))
    fade("DOME road teams at 35°F or colder", (t.climate == "dome") & road_cold & (t.temp <= 35))
    fade("WARM-city road teams at 35°F or colder", (t.climate == "warm") & road_cold & (t.temp <= 35))
    fade("CONTROL: cold-weather road teams at 35°F or colder", (t.climate == "cold") & road_cold & (t.temp <= 35))
    fade("CONTROL: ALL road teams at 35°F or colder", road_cold & (t.temp <= 35))

    say()
    say("## 7. Creative: West Coast teams at night")
    say()
    on = lambda label, m: fade(label, m)  # noqa: E731
    g_all = (t.team_tz == "PT") & (t.opp_tz == "ET") & t.primetime
    m = g_all.fillna(False).to_numpy(dtype=bool)
    g = t[m & ~m[mirror]]
    say(f"- Bet ON Pacific teams at night vs Eastern teams: {rec(g.ats)}")
    for site, label in (("H", "at home"), ("A", "on the road")):
        mm = (g_all & (t.site == site)).fillna(False).to_numpy(dtype=bool)
        gg = t[mm & ~mm[mirror]]
        say(f"  - {label}: {rec(gg.ats)}")
    mm = ((t.team_tz == "PT") & (t.opp_tz == "ET") & (t.kick_slot == "early")).fillna(False).to_numpy(dtype=bool)
    gg = t[mm & ~mm[mirror]]
    say(f"- Same matchup in EARLY games (body clock works against them): bet on {rec(gg.ats)}")

    (DATA_DIR / "deep_dives.md").write_text("\n".join(out), encoding="utf-8")


if __name__ == "__main__":
    main()
