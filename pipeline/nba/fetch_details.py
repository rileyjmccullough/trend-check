"""
Trend Check NBA - download per-game details from ESPN's public game summary:
referees, national TV, and whether the game went to overtime.

One call per game (~18,500 the first time; only new games after that).
Saves to data/nba/nba_game_details.csv every 500 games, so it can be stopped
and restarted without losing work.

Run after fetch_espn.py:  python pipeline/nba/fetch_details.py
"""

from __future__ import annotations

import csv
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from fetch_espn import get_json  # noqa: E402  (same polite downloader with retries)

ROOT = HERE.parents[1]
RAW = ROOT / "data" / "nba" / "nba_games_raw.csv"
OUT = ROOT / "data" / "nba" / "nba_game_details.csv"
SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={e}"
FIELDS = ["event_id", "officials", "crew_chief", "national_tv", "networks", "overtime"]
WORKERS = 6
NATIONAL = {"ESPN", "ABC", "TNT", "NBA TV", "NBATV", "ESPN2", "TBS", "Prime Video", "Peacock", "NBC"}


def details(event_id: str) -> dict:
    s = get_json(SUMMARY.format(e=event_id))
    officials = [o.get("displayName", "") for o in (s.get("gameInfo") or {}).get("officials", [])]
    comp = (s.get("header") or {}).get("competitions", [{}])[0]
    nets = []
    national = False
    for b in comp.get("broadcasts", []) or []:
        name = (b.get("media") or {}).get("shortName") or ""
        market = (b.get("market") or {}).get("type", "")
        nets.append(name)
        if market.lower() == "national" or name in NATIONAL:
            national = True
    # More than 4 scoring periods for either team = overtime.
    periods = max((len(c.get("linescores") or []) for c in comp.get("competitors", [])), default=0)
    return {
        "event_id": event_id,
        "officials": ";".join(o for o in officials if o),
        "crew_chief": officials[0] if officials else "",  # ESPN lists the crew chief first
        "national_tv": int(national),
        "networks": ";".join(n for n in nets if n),
        "overtime": int(periods > 4) if periods else "",
    }


def safe(event_id: str):
    try:
        return details(event_id)
    except Exception as err:  # noqa: BLE001
        print(f"  skipped {event_id}: {err}", flush=True)
        return None


def main() -> None:
    with RAW.open(newline="", encoding="utf-8") as f:
        games = [r for r in csv.DictReader(f) if r["completed"] == "1"]
    done: dict[str, dict] = {}
    if OUT.exists():
        with OUT.open(newline="", encoding="utf-8") as f:
            done = {r["event_id"]: r for r in csv.DictReader(f)}
    todo = [g["event_id"] for g in games if g["event_id"] not in done]
    print(f"{len(done):,} games already have details; fetching {len(todo):,} more...", flush=True)

    def save():
        with OUT.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            for row in sorted(done.values(), key=lambda r: r["event_id"]):
                w.writerow({k: row.get(k, "") for k in FIELDS})

    with ThreadPoolExecutor(WORKERS) as pool:
        for i in range(0, len(todo), 500):
            for row in pool.map(safe, todo[i:i + 500]):
                if row:
                    done[row["event_id"]] = row
            save()
            print(f"  {min(i + 500, len(todo)):,}/{len(todo):,}", flush=True)
    save()
    print(f"Saved details for {len(done):,} games to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
