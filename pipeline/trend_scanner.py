"""
Trend Check - Phase 2, Part B: the Trend Scanner.

This is the honest version of what "trend" websites do. We:
  1. Build ~50 simple filters ("home", "underdog", "off a bye", "wind 15+"...).
  2. Try EVERY combination of up to 3 filters, for both the spread and totals.
  3. Keep combos with 100+ games in the discovery seasons (1999-2015).
  4. Rank them using ONLY 1999-2015, picking whichever side looked better.
  5. Check the top 25 on 2016-now - seasons the scanner never looked at.
  6. Apply a Benjamini-Hochberg false-discovery correction.

If a trend is a real edge it should keep working in the test seasons. If it
was luck, it should fall back toward 50%.

Run:  python pipeline/trend_scanner.py
Writes: data/scanner.json (for the website) and data/scanner_report.md
"""

from __future__ import annotations

import itertools
import json

import numpy as np
import pandas as pd
from scipy.stats import binom

from stats_utils import (
    BREAK_EVEN_110,
    DATA_DIR,
    DISCOVERY_LAST_SEASON,
    benjamini_hochberg,
    load_played,
    roi_110,
    wilson_ci,
)

MIN_GAMES = 100   # discovery-season games a combo needs to be considered
TOP_N = 25        # how many top discovery trends to check on the test seasons
MAX_FILTERS = 3


# ---------------------------------------------------------------------------
# Filters ("atoms"). Grouped into families; a combo never uses two filters from
# the same family (e.g. "spread 0-3" AND "spread 10+" makes no sense).
# Each entry: family -> {label: function(table) -> True/False per row}
# ---------------------------------------------------------------------------
FAMILIES = {
    "site": {
        "home": lambda t: t.site == "H",
        "away": lambda t: t.site == "A",
    },
    "role": {
        "favorite": lambda t: t.spread < 0,
        "underdog": lambda t: t.spread > 0,
    },
    "spread_size": {
        "spread 0-3": lambda t: t.spread.abs() <= 3,
        "spread 3.5-6.5": lambda t: t.spread.abs().between(3.5, 6.5),
        "spread 7-9.5": lambda t: t.spread.abs().between(7, 9.5),
        "spread 10+": lambda t: t.spread.abs() >= 10,
    },
    "division": {
        "division game": lambda t: t.div_game,
        "non-division game": lambda t: ~t.div_game,
    },
    "kickoff": {
        "early kickoff": lambda t: t.kick_slot == "early",
        "late-afternoon kickoff": lambda t: t.kick_slot == "late",
        "night game": lambda t: t.kick_slot == "night",
    },
    "weekday": {
        "Thursday": lambda t: t.weekday == "Thursday",
        "Saturday": lambda t: t.weekday == "Saturday",
        "Sunday": lambda t: t.weekday == "Sunday",
        "Monday": lambda t: t.weekday == "Monday",
    },
    "game_type": {
        "regular season": lambda t: ~t.is_playoff,
        "playoffs": lambda t: t.is_playoff,
    },
    "last_week": {
        "won last week": lambda t: t.prev_win_loss == 1,
        "lost last week": lambda t: t.prev_win_loss == -1,
        "lost by 14+ last week": lambda t: t.prev_margin <= -14,
        "won by 14+ last week": lambda t: t.prev_margin >= 14,
        "won by 21+ last week": lambda t: t.prev_margin >= 21,
        "lost by 1-7 last week": lambda t: t.prev_margin.between(-7, -1),
        "won by 1-7 last week": lambda t: t.prev_margin.between(1, 7),
    },
    "last_ats": {
        "covered last week": lambda t: t.prev_ats == 1,
        "failed to cover last week": lambda t: t.prev_ats == -1,
    },
    "ats_streak": {
        "covered 2+ straight": lambda t: t.ats_streak >= 2,
        "covered 3+ straight": lambda t: t.ats_streak >= 3,
        "failed to cover 2+ straight": lambda t: t.ats_streak <= -2,
        "failed to cover 3+ straight": lambda t: t.ats_streak <= -3,
    },
    "rest": {
        "short week": lambda t: t.short_week,
        "off a bye": lambda t: t.off_bye,
        "rest edge 3+ days": lambda t: t.rest_adv >= 3,
        "rest deficit 3+ days": lambda t: t.rest_adv <= -3,
    },
    "roof": {
        "outdoors": lambda t: t.roof == "outdoors",
        "dome/closed roof": lambda t: t.roof.isin(["dome", "closed"]),
    },
    "weather": {
        "temp 32F or colder": lambda t: t.temp <= 32,
        "temp 80F+": lambda t: t.temp >= 80,
        "wind 15+ mph": lambda t: t.wind >= 15,
    },
    "travel": {
        "body clock 2+ hrs behind": lambda t: t.tz_shift >= 2,   # West team in East
        "body clock 2+ hrs ahead": lambda t: t.tz_shift <= -2,   # East team in West
    },
    "rematch": {
        "rematch this season": lambda t: t.met_before >= 1,
        "lost last meeting": lambda t: t.lost_prev_meeting,
        "won last meeting": lambda t: t.prev_meeting_margin > 0,
    },
    "season_phase": {
        "weeks 1-4": lambda t: (t.week <= 4) & ~t.is_playoff,
        "weeks 5-12": lambda t: t.week.between(5, 12) & ~t.is_playoff,
        "weeks 13+": lambda t: (t.week >= 13) & ~t.is_playoff,
    },
    "total": {
        "total 40 or less": lambda t: t.total_line <= 40,
        "total 40.5-46.5": lambda t: t.total_line.between(40.5, 46.5),
        "total 47+": lambda t: t.total_line >= 47,
    },
    # ---- creative filters --------------------------------------------------
    "referee": {
        "over-leaning referee": lambda t: t.ref_over_rate >= 0.55,
        "under-leaning referee": lambda t: t.ref_over_rate <= 0.45,
    },
    "quarterback": {
        "new starting QB": lambda t: t.qb_change,
        "opponent has new QB": lambda t: t.opp_qb_change,
    },
    "coach_ot": {
        "first-year coach": lambda t: t.new_coach,
        "after overtime game": lambda t: t.prev_ot,
    },
    "record": {
        "winning record": lambda t: (t.win_pct > 0.5) & (t.games_before >= 4),
        "losing record": lambda t: (t.win_pct < 0.5) & (t.games_before >= 4),
    },
    "next_game": {
        "next game is division": lambda t: t.next_div,
        "next game is at night": lambda t: t.next_prime,
    },
    "climate": {
        "dome team": lambda t: t.climate == "dome",
        "warm-weather team": lambda t: t.climate == "warm",
        "cold-weather team": lambda t: t.climate == "cold",
    },
    "surface": {
        "grass field": lambda t: t.surface == "grass",
        "turf field": lambda t: t.surface == "turf",
    },
}


def build_atoms(t: pd.DataFrame, families: dict) -> list[tuple[str, str, np.ndarray]]:
    atoms = []
    for family, filters in families.items():
        for label, rule in filters.items():
            mask = rule(t).fillna(False).to_numpy(dtype=bool)
            atoms.append((family, label, mask))
    return atoms


def all_combos(atoms):
    """Every combination of 1..MAX_FILTERS atoms from different families."""
    for k in range(1, MAX_FILTERS + 1):
        for combo in itertools.combinations(range(len(atoms)), k):
            families = {atoms[i][0] for i in combo}
            if len(families) == k:
                yield combo


def two_sided_p(wins: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Exact two-sided binomial p-value vs 50% (vectorized; exact because 50% is symmetric)."""
    lo = binom.cdf(np.minimum(wins, n - wins), n, 0.5)
    return np.minimum(1.0, 2 * lo)


def scan(t: pd.DataFrame, families: dict | None = None, split: int = DISCOVERY_LAST_SEASON) -> pd.DataFrame:
    """Test every combo of filters. `families` and `split` default to the NFL setup."""
    atoms = build_atoms(t, families or FAMILIES)
    mirror = t["mirror"].to_numpy()
    row = t["row"].to_numpy()
    disc = (t["season"] <= split).to_numpy()
    ats, ou = t["ats"].to_numpy(), t["ou"].to_numpy()

    records = []
    for combo in all_combos(atoms):
        mask = atoms[combo[0]][2].copy()
        for i in combo[1:]:
            mask &= atoms[i][2]
        if mask.sum() < MIN_GAMES:  # quick skip: can't reach 100 games
            continue
        name = " + ".join(atoms[i][1] for i in combo)

        # Spread bets: the matching team, skipping games where both teams match.
        ats_rows = mask & ~mask[mirror]
        # Totals: one bet per game (count a game once even if both teams match).
        ou_rows = mask & (~mask[mirror] | (row < mirror))

        for market, rows, res in (("ats", ats_rows, ats), ("ou", ou_rows, ou)):
            rec = {"name": name, "n_filters": len(combo), "market": market}
            for era, era_mask in (("d", rows & disc), ("t", rows & ~disc)):
                rec[f"{era}W"] = int(np.count_nonzero(era_mask & (res == 1)))
                rec[f"{era}L"] = int(np.count_nonzero(era_mask & (res == -1)))
                rec[f"{era}P"] = int(np.count_nonzero(era_mask & (res == 0)))
            if rec["dW"] + rec["dL"] >= MIN_GAMES:
                records.append(rec)

    df = pd.DataFrame(records)

    # Pick the side using ONLY discovery seasons. If "on" lost, the trend is "fade".
    flip = df["dW"] < df["dL"]
    for era in ("d", "t"):
        w, l = df[f"{era}W"].copy(), df[f"{era}L"].copy()
        df[f"{era}W"] = np.where(flip, l, w)
        df[f"{era}L"] = np.where(flip, w, l)
    side_on = np.where(df["market"] == "ats", "bet on", "over")
    side_off = np.where(df["market"] == "ats", "bet against", "under")
    df["side"] = np.where(flip, side_off, side_on)

    # Combos that produce exactly the same bets are the same test, so keep only
    # the simplest one. This catches redundant filters ("wind 15+" vs
    # "wind 15+ + outdoors") AND mirror images ("bet against home teams in
    # division games" = "bet on road teams in division games").
    sig = ["market", "dW", "dL", "dP", "tW", "tL", "tP"]
    df = df.sort_values(["n_filters", "name"]).drop_duplicates(sig).reset_index(drop=True)

    for era in ("d", "t"):
        n = df[f"{era}W"] + df[f"{era}L"]
        df[f"{era}N"] = n
        df[f"{era}Pct"] = df[f"{era}W"] / n.where(n > 0)
        df[f"{era}P_value"] = two_sided_p(df[f"{era}W"].to_numpy(), n.to_numpy())
    return df


def outcome(test_pct: float) -> str:
    if test_pct > BREAK_EVEN_110:
        return "held up"
    if test_pct > 0.5:
        return "faded"
    return "fell apart"


def entry(r: pd.Series) -> dict:
    """One trend, in the shape the website uses."""
    def era(e):
        w, l, p = int(r[f"{e}W"]), int(r[f"{e}L"]), int(r[f"{e}P"])
        lo, hi = wilson_ci(w, w + l)
        return {"w": w, "l": l, "p": p, "win_pct": r[f"{e}Pct"], "roi": roi_110(w, l),
                "ci_low": lo, "ci_high": hi, "p_value": r[f"{e}P_value"]}
    return {
        "name": r["name"], "filters": r["name"].split(" + "), "market": r["market"],
        "side": r["side"], "discovery": era("d"), "test": era("t"),
        "bh_survivor_discovery": bool(r["bh_disc"]), "outcome": outcome(r["tPct"]),
    }


def main() -> None:
    t = load_played()
    run(t, FAMILIES, DISCOVERY_LAST_SEASON, DATA_DIR, f"1999-{DISCOVERY_LAST_SEASON}",
        f"{DISCOVERY_LAST_SEASON + 1}-{int(t.season.max())}", exclude_word="wind")


def run(t: pd.DataFrame, families: dict, split: int, out_dir, discovery_label: str, test_label: str,
        exclude_word: str | None = None) -> None:
    """
    Scan, apply the FDR correction, write the report + website JSON to out_dir.
    exclude_word: also report the "looks amazing" numbers without trends that
    use this filter (NFL: "wind", the one effect that carries forward).
    """
    df = scan(t, families, split)

    # ---- FDR on the discovery seasons (every combo tested counts) -----------
    df["bh_disc"] = benjamini_hochberg(df["dP_value"].tolist())
    n_tests = len(df)
    n_raw_sig = int((df["dP_value"] < 0.05).sum())
    n_bh = int(df["bh_disc"].sum())

    # "Looks amazing" = 55%+ in discovery with p < 0.05.
    amazing = df[(df["dPct"] >= 0.55) & (df["dP_value"] < 0.05)]
    amazing_held = int((amazing["tPct"] > BREAK_EVEN_110).sum())
    # Baseline: how often does ANY combo beat 52.4% in the test seasons?
    base_rate = float((df["tPct"] > BREAK_EVEN_110).mean())
    # Same comparison with wind trends removed (wind is the one effect that
    # carries forward - see deep_dives.py - so it props up the totals above).
    no_wind = df[~df["name"].str.contains(exclude_word)] if exclude_word else df
    amazing_nw = no_wind[(no_wind["dPct"] >= 0.55) & (no_wind["dP_value"] < 0.05)]
    amazing_nw_held = int((amazing_nw["tPct"] > BREAK_EVEN_110).sum())
    base_rate_nw = float((no_wind["tPct"] > BREAK_EVEN_110).mean())

    # ---- Top 25 by discovery evidence, checked on unseen seasons -----------
    top = df.sort_values("dP_value").head(TOP_N).copy()
    top["bh_test"] = benjamini_hochberg(top["tP_value"].tolist())
    # Only a trend that kept going the SAME direction counts as confirmed.
    top["confirmed"] = top["bh_test"] & (top["tPct"] > 0.5)

    # ---- report ------------------------------------------------------------
    md = [
        "# Trend Scanner results",
        "",
        f"- Filters: {sum(len(f) for f in families.values())} across {len(families)} families; "
        f"combos of up to {MAX_FILTERS}; spread and totals.",
        f"- Distinct trends with {MIN_GAMES}+ discovery games: **{n_tests:,}**",
        f"- Significant at p < 0.05 in discovery (no correction): **{n_raw_sig:,}** "
        f"(luck alone would give about {round(0.05 * n_tests):,})",
        f"- Survive Benjamini-Hochberg (5% FDR) in discovery: **{n_bh}**",
        f"- 'Looks amazing' (55%+ and p < 0.05 in {discovery_label}): **{len(amazing)}** -> "
        f"profitable in {test_label}: **{amazing_held}** "
        f"({amazing_held / max(len(amazing), 1):.0%})",
        f"- Baseline: share of ALL trends profitable in the test seasons: {base_rate:.0%}",
        *([f"- Without {exclude_word} filters: {len(amazing_nw)} looked amazing -> {amazing_nw_held} profitable "
           f"({amazing_nw_held / max(len(amazing_nw), 1):.0%}) vs {base_rate_nw:.0%} for random trends"]
          if exclude_word else []),
        "",
        f"## Top {TOP_N} discovery trends, checked on {test_label}",
        "",
        "| # | Trend | Market | Side | Discovery | Test | Test p | Outcome |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(top.itertuples(), 1):
        md.append(
            f"| {i} | {r.name} | {r.market.upper()} | {r.side} | "
            f"{r.dW}-{r.dL}-{r.dP} ({r.dPct:.1%}) | {r.tW}-{r.tL}-{r.tP} ({r.tPct:.1%}) | "
            f"{r.tP_value:.3f} | {outcome(r.tPct)}{' (BH-confirmed)' if r.confirmed else ''} |"
        )
    md += ["", f"Confirmed on test seasons after BH (25 tests): **{int(top.confirmed.sum())}**"]
    bh_rows = df[df.bh_disc].sort_values("dP_value")
    md += ["", "## All discovery BH survivors and how they did afterward", ""]
    for r in bh_rows.itertuples():
        md.append(f"- {r.market.upper()} {r.side}: {r.name} - discovery {r.dPct:.1%} "
                  f"(n={r.dN}), test {r.tPct:.1%} (n={r.tN}) -> {outcome(r.tPct)}")
    report = "\n".join(md)
    print(report)
    (out_dir / "scanner_report.md").write_text(report, encoding="utf-8")

    # ---- website JSON --------------------------------------------------------
    # Leaderboard: top 25 plus the 25 flashiest "looks amazing" trends, so the
    # site can show both what held up and what fell apart.
    flashy = amazing.sort_values("dPct", ascending=False).head(25)
    board = pd.concat([top, flashy]).drop_duplicates(["name", "market"])
    payload = {
        "summary": {
            "n_tests": n_tests, "raw_significant": n_raw_sig, "bh_survivors": n_bh,
            "looks_amazing": len(amazing), "looks_amazing_held": amazing_held,
            "looks_amazing_avg_test_pct": float(amazing["tPct"].mean()) if len(amazing) else None,
            "baseline_test_profitable": base_rate, "top_n": TOP_N,
            "no_wind_looks_amazing": len(amazing_nw), "no_wind_looks_amazing_held": amazing_nw_held,
            "no_wind_baseline_test_profitable": base_rate_nw, "excluded_word": exclude_word,
            "top_confirmed": int(top.confirmed.sum()), "min_games": MIN_GAMES,
            "discovery": discovery_label, "test": test_label,
        },
        "top": [entry(r) for _, r in top.iterrows()],
        "leaderboard": [entry(r) for _, r in board.iterrows()],
        "bh_survivors": [entry(r) for _, r in bh_rows.iterrows()],
    }
    (out_dir / "scanner.json").write_text(json.dumps(payload, indent=1), encoding="utf-8")
    print(f"\nWrote scanner.json and scanner_report.md to {out_dir}")


if __name__ == "__main__":
    main()
