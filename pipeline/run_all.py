"""
Run the whole Trend Check data pipeline (NFL + NBA), in order, with one command:

    python pipeline/run_all.py          # both sports
    python pipeline/run_all.py nfl      # just the NFL
    python pipeline/run_all.py nba      # just the NBA

If any step fails - including the line-sign verification - it stops right
there, so bad data never reaches the website. The GitHub Action uses this too.
"""

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
NFL_STEPS = [
    "build_data.py",       # download + build NFL features
    "verify_data.py",      # sanity checks (fails loudly if the data looks wrong)
    "test_theories.py",    # the 14 popular NFL theories
    "trend_scanner.py",    # the NFL scanner
    "deep_dives.py",       # digging into suspicious NFL results
]
NBA_STEPS = [
    "nba/fetch_espn.py",   # download new NBA games + lines from ESPN
    "nba/fetch_details.py",  # referees, national TV, overtime for new games
    "nba/build_nba.py",    # build NBA features
    "nba/verify_nba.py",   # NBA sanity checks
    "nba/analyze_nba.py",  # NBA theories + scanner
    "nba/deep_dives_nba.py",  # digging into suspicious NBA results
]

which = sys.argv[1] if len(sys.argv) > 1 else "all"
steps = {"nfl": NFL_STEPS, "nba": NBA_STEPS}.get(which, NFL_STEPS + NBA_STEPS)

for step in steps:
    print(f"\n=== {step} ===", flush=True)
    result = subprocess.run([sys.executable, str(HERE / step)], cwd=HERE.parent)
    if result.returncode != 0:
        print(f"\nSTOPPED: {step} failed (exit code {result.returncode}).")
        sys.exit(result.returncode)

print("\nAll pipeline steps finished. Website data is in data/ and data/nba/.")
