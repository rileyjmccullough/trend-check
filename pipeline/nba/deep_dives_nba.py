"""
Trend Check NBA - deep dives into results that look better than they are.

Run after analyze_nba.py:  python pipeline/nba/deep_dives_nba.py
Writes data/nba/deep_dives.md
"""

from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from analyze_nba import FAMILIES, SPLIT, season_label  # noqa: E402
from stats_utils import BREAK_EVEN_110, load_played, summarize  # noqa: E402
from trend_scanner import scan  # noqa: E402

NBA_DIR = HERE.parents[1] / "data" / "nba"
out: list[str] = []


def say(s: str = "") -> None:
    print(s)
    out.append(s)


def rec(res) -> str:
    s = summarize(res)
    return f"{s['w']}-{s['l']}-{s['p']} ({s['win_pct']:.1%}, n={s['n']})"


def main() -> None:
    t = load_played(NBA_DIR / "nba_team_games.csv")
    games = t.drop_duplicates("game_id")

    say("# NBA deep dives")
    say()
    say("## 1. Over/under by season (do totals drift?)")
    say()
    say("| Season | Overs | Avg total line | Avg points | Points vs line |")
    say("|---|---|---|---|---|")
    for s, g in games.groupby("season"):
        pts = g.points_for + g.points_against
        say(f"| {season_label(s)} | {rec(g.ou)} | {g.total_line.mean():.1f} | {pts.mean():.1f} | {(pts - g.total_line).mean():+.1f} |")
    say()

    say("## 2. Why do 'looks amazing' trends beat random ones afterward?")
    say()
    df = scan(t, FAMILIES, SPLIT)
    amazing = df[(df.dPct >= 0.55) & (df.dP_value < 0.05)]
    base = (df.tPct > BREAK_EVEN_110).mean()
    say(f"- All: {len(amazing)} looked amazing; {(amazing.tPct > BREAK_EVEN_110).mean():.0%} profitable afterward "
        f"vs {base:.0%} of all trends; average test win % {amazing.tPct.mean():.1%}")
    for market in ("ats", "ou"):
        a, d = amazing[amazing.market == market], df[df.market == market]
        if len(a):
            say(f"- {market.upper()} only: {len(a)} looked amazing; {(a.tPct > BREAK_EVEN_110).mean():.0%} profitable "
                f"afterward vs {(d.tPct > BREAK_EVEN_110).mean():.0%} of all {market.upper()} trends; "
                f"average test win % {a.tPct.mean():.1%}")
    # Many "amazing" trends are near-copies of each other (same games, one
    # filter different). Count how many distinct filters they're built from.
    words = pd.Series([f for name in amazing.name for f in name.split(" + ")]).value_counts()
    say(f"- Most common filters in 'looks amazing' trends: "
        + ", ".join(f"{k} ({v})" for k, v in words.head(6).items()))
    held = amazing[amazing.tPct > BREAK_EVEN_110]
    hw = pd.Series([f for name in held.name for f in name.split(" + ")]).value_counts()
    say(f"- ...and in the ones that held up: " + ", ".join(f"{k} ({v})" for k, v in hw.head(6).items()))
    say()

    say("## 3. The one 'maybe' theory: first home game after a 4+ game road trip")
    say()
    m = t.home_after_trip.astype(bool)
    g = t[m & ~m.to_numpy()[t.mirror.to_numpy()]]
    say(f"- Betting against: {rec(-g.ats)}")
    for lo, hi in ((2013, 2016), (2017, 2019), (2020, 2022), (2023, 2100)):
        part = g[g.season.between(lo, hi)]
        say(f"  - {season_label(lo)} to {season_label(min(hi, int(t.season.max())))}: {rec(-part.ats)}")
    for n in (3, 5):
        prev = t.groupby(["team", "season"])["road_trip_game"].shift(1)
        mm = ((t.site == "H") & (prev >= n)).to_numpy()
        gg = t[mm & ~mm[t.mirror.to_numpy()]]
        say(f"- Same idea after {n}+ road games: {rec(-gg.ats)}")
    say()

    say("## 4. Back-to-backs: the market already prices fatigue")
    say()
    b2b = t[t.b2b.astype(bool)]
    rested = t[~t.b2b.astype(bool)]
    say(f"- Teams on a back-to-back win straight up {np.mean(b2b.win_loss == 1):.1%} "
        f"vs {np.mean(rested.win_loss == 1):.1%} for other teams, but cover {rec(b2b.ats)}")
    say(f"- Average spread on a back-to-back: {b2b.spread.mean():+.2f} vs {rested.spread.mean():+.2f} otherwise")

    say()
    say("## 5. The cluster behind most 'held up' scanner trends: a close win last game")
    say()
    say("Many surviving scanner trends are copies of one idea: bet AGAINST a team that won its last game by 1-5.")
    mirror = t.mirror.to_numpy()
    for label, mm in (
        ("won last by 1-5 (any game)", t.prev_margin.between(1, 5)),
        ("won last by 1-5 + spread 0-3", t.prev_margin.between(1, 5) & (t.spread.abs() <= 3)),
        ("won last by 1-5 + back-to-back", t.prev_margin.between(1, 5) & t.b2b.astype(bool)),
        ("won last by 6-10 (control)", t.prev_margin.between(6, 10)),
    ):
        mm = mm.to_numpy()
        gg = t[mm & ~mm[mirror]]
        d, te = gg[gg.season <= SPLIT], gg[gg.season > SPLIT]
        say(f"- Bet against, {label}: discovery {rec(-d.ats)}, test {rec(-te.ats)}")

    (NBA_DIR / "deep_dives.md").write_text("\n".join(out), encoding="utf-8")


if __name__ == "__main__":
    main()
