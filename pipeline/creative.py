"""
Shared helpers for the "creative" features (both sports).

The key rule: a feature may only use information you could have known BEFORE
the game. A referee's tendency is measured on PREVIOUS seasons only, never on
the season being tested - otherwise the test would be peeking at its own answers.
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def ref_prior_rates(games: pd.DataFrame, ref_col: str, result_col: str, min_games: int = 50) -> pd.DataFrame:
    """
    For each game, the referee's record in all EARLIER seasons:
      <result_col> is +1 / -1 / 0 per game (e.g. over/under, or home cover).
    Returns a DataFrame (same index as `games`) with:
      ref_prior_n    - graded games this referee worked in earlier seasons
      ref_prior_rate - share of those that were +1 (NaN if fewer than min_games)
    """
    g = games[[ref_col, "season", result_col]].copy()
    g["plus"] = (g[result_col] == 1).astype(int)
    g["graded"] = g[result_col].isin([1, -1]).astype(int)
    per = g[g[ref_col].fillna("") != ""].groupby([ref_col, "season"])[["plus", "graded"]].sum().reset_index()
    per = per.sort_values([ref_col, "season"])
    # Cumulative totals through the PREVIOUS season (shift by one season).
    per["prior_plus"] = per.groupby(ref_col)["plus"].cumsum() - per["plus"]
    per["prior_n"] = per.groupby(ref_col)["graded"].cumsum() - per["graded"]
    out = g[[ref_col, "season"]].merge(per[[ref_col, "season", "prior_plus", "prior_n"]],
                                       on=[ref_col, "season"], how="left")
    out.index = games.index
    # Rounded to 3 decimals HERE, so the analysis and the website's data file
    # use the exact same number (otherwise 0.54955 vs 0.550 flips a threshold).
    rate = (out["prior_plus"] / out["prior_n"].where(out["prior_n"] >= min_games)).round(3)
    return pd.DataFrame({"ref_prior_n": out["prior_n"].fillna(0), "ref_prior_rate": rate}, index=games.index)


def win_pct_before(t: pd.DataFrame, group: list[str]) -> pd.Series:
    """Team's win % entering each game (ties count half). NaN before its first game."""
    w = (t["win_loss"] == 1).astype(float) + 0.5 * (t["win_loss"] == 0)
    played = t["win_loss"].notna().astype(float)
    by = t.assign(_w=w, _p=played).groupby(group, sort=False)
    wins = by["_w"].cumsum() - w
    games = by["_p"].cumsum() - played
    return (wins / games.where(games > 0)).astype(float).round(3)  # see ref_prior_rates


def surface_kind(s: pd.Series) -> pd.Series:
    """'grass' or 'turf' (any artificial surface). Blank stays NaN."""
    s = s.fillna("").str.strip().str.lower()
    return pd.Series(np.where(s == "", None, np.where(s.str.contains("grass"), "grass", "turf")), index=s.index)
