"""
Shared statistics for Trend Check.

Every trend boils down to a list of bets that won (W), lost (L) or pushed (P).
From that we compute:
  - win %          W / (W + L)          (pushes are refunded, so they're ignored)
  - ROI at -110    risk $110 to win $100 on each bet
  - 95% CI         Wilson interval: the range the "true" win % probably sits in
  - p-value        how often pure luck (a coin flip) would look at least this
                   far from 50%. Small = less likely to be luck.
"""

from __future__ import annotations

import math

from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import binomtest

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DISCOVERY_LAST_SEASON = 2015


def load_played(path: Path | None = None) -> pd.DataFrame:
    """
    Played team-game rows that have a betting line, plus `mirror`: the row
    number of the opponent's row. Default file: the NFL data/team_games.csv.
    """
    t = pd.read_csv(path or DATA_DIR / "team_games.csv", dtype={"game_id": str})
    t = t[t["played"] & t["spread"].notna()].reset_index(drop=True)
    t["row"] = np.arange(len(t))
    # Each game_id has exactly two rows; the mirror of one is the other.
    other = t.groupby("game_id")["row"].transform("sum") - t["row"]
    t["mirror"] = other
    return t


def one_side_only(mask: np.ndarray, mirror: np.ndarray) -> np.ndarray:
    """
    Drop games where BOTH teams match the trend. Betting both sides of a game
    always nets one win + one loss, so those games just pad the sample.
    """
    return mask & ~mask[mirror]

BREAK_EVEN_110 = 110 / 210  # 52.38% - what you must win to break even at -110
# Two-team 6-point teaser at -120: you must win BOTH legs. Risk 120 to win 100,
# so both legs must hit 120/220 = 54.5% of the time -> each leg sqrt(0.545).
TEASER_LEG_BREAK_EVEN = math.sqrt(120 / 220)  # 73.85%


def wilson_ci(wins: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% confidence interval for a win rate (Wilson method, works for small n)."""
    if n == 0:
        return (float("nan"), float("nan"))
    p = wins / n
    denom = 1 + z**2 / n
    center = (p + z**2 / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / denom
    return (center - half, center + half)


def roi_110(wins: int, losses: int) -> float:
    """Profit per dollar risked when every bet is -110 (risk 1.1 to win 1)."""
    risked = 1.1 * (wins + losses)
    return (wins - 1.1 * losses) / risked if risked else float("nan")


def p_value(wins: int, n: int, null: float = 0.5) -> float:
    """Two-sided binomial test: could luck at rate `null` produce this?"""
    if n == 0:
        return float("nan")
    return binomtest(wins, n, null).pvalue


def summarize(results, null: float = 0.5) -> dict:
    """
    results: iterable of +1 (win), -1 (loss), 0 (push).
    Returns a dict with the record and all the stats above.
    """
    results = list(results)
    w = sum(1 for r in results if r == 1)
    l = sum(1 for r in results if r == -1)
    p = sum(1 for r in results if r == 0)
    n = w + l
    lo, hi = wilson_ci(w, n)
    return {
        "w": w, "l": l, "p": p, "n": n,
        "win_pct": w / n if n else float("nan"),
        "roi": roi_110(w, l),
        "ci_low": lo, "ci_high": hi,
        "p_value": p_value(w, n, null),
    }


def benjamini_hochberg(p_values: list[float], alpha: float = 0.05) -> list[bool]:
    """
    False-discovery-rate correction. When you test thousands of trends, some
    will look great by luck. BH keeps only results strong enough that, on
    average, no more than `alpha` (5%) of the "discoveries" are flukes.
    Returns True/False for each p-value: does it survive?
    """
    m = len(p_values)
    order = sorted(range(m), key=lambda i: p_values[i])
    cutoff_rank = 0
    for rank, i in enumerate(order, start=1):
        if p_values[i] <= alpha * rank / m:
            cutoff_rank = rank
    survivors = set(order[:cutoff_rank])
    return [i in survivors for i in range(m)]


def verdict(disc: dict, test: dict, overall: dict, break_even: float = BREAK_EVEN_110) -> str:
    """
    Plain-English verdict, using the same rules for every trend:
      REAL EDGE - profitable in BOTH eras, and overall p < 0.05
      MAYBE     - better than a coin flip in both eras and profitable in at least one
      NOISE     - anything else
    """
    both_profitable = disc["win_pct"] > break_even and test["win_pct"] > break_even
    if both_profitable and overall["p_value"] < 0.05:
        return "real edge"
    coin = 0.5 if break_even < 0.6 else break_even - 0.025  # teasers: "close to break-even"
    if (
        disc["win_pct"] > coin
        and test["win_pct"] > coin
        and (disc["win_pct"] > break_even or test["win_pct"] > break_even)
    ):
        return "maybe"
    return "noise"
