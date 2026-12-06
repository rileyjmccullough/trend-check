"""
Weather FORECASTS for upcoming NFL games (Open-Meteo: free, no account or key).

nflverse only records temperature and wind after a game is played. To let the
weather trends (windy unders, dome teams in the cold...) match upcoming games,
we fetch the forecast at each outdoor stadium for kickoff and the next two hours.

These are forecasts, not measurements: the website labels them that way.
If the forecast service is down, the pipeline simply carries on without them.
"""

from __future__ import annotations

import json
import urllib.request
from datetime import date, timedelta

import pandas as pd

# Home stadium coordinates (latitude, longitude), nflverse team codes.
STADIUMS = {
    "ARI": (33.5276, -112.2626), "ATL": (33.7554, -84.4008), "BAL": (39.2780, -76.6227),
    "BUF": (42.7738, -78.7870), "CAR": (35.2258, -80.8528), "CHI": (41.8623, -87.6167),
    "CIN": (39.0955, -84.5161), "CLE": (41.5061, -81.6995), "DAL": (32.7473, -97.0945),
    "DEN": (39.7439, -105.0201), "DET": (42.3400, -83.0456), "GB": (44.5013, -88.0622),
    "HOU": (29.6847, -95.4107), "IND": (39.7601, -86.1639), "JAX": (30.3239, -81.6373),
    "KC": (39.0489, -94.4839), "LA": (33.9535, -118.3392), "LAC": (33.9535, -118.3392),
    "LV": (36.0909, -115.1833), "MIA": (25.9580, -80.2389), "MIN": (44.9737, -93.2581),
    "NE": (42.0909, -71.2643), "NO": (29.9511, -90.0812), "NYG": (40.8135, -74.0745),
    "NYJ": (40.8135, -74.0745), "PHI": (39.9008, -75.1675), "PIT": (40.4468, -80.0158),
    "SF": (37.4030, -121.9700), "SEA": (47.5952, -122.3316), "TB": (27.9759, -82.5033),
    "TEN": (36.1665, -86.7713), "WAS": (38.9076, -76.8645),
}
URL = ("https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
       "&hourly=temperature_2m,wind_speed_10m&temperature_unit=fahrenheit"
       "&wind_speed_unit=mph&forecast_days=10&timezone=America/New_York")


def _get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "TrendCheck/1.0 (research)"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def nfl_forecasts(games: pd.DataFrame) -> pd.DataFrame:
    """
    games: clean one-row-per-game table. Returns game_id, temp, wind for
    unplayed, outdoor, non-neutral games in the next 9 days (may be empty).
    """
    today = date.today()
    soon = games[
        ~games["played"] & ~games["neutral"] & (games["roof"] == "outdoors")
        & (pd.to_datetime(games["gameday"]).dt.date.between(today, today + timedelta(days=9)))
        & games["home_team"].isin(STADIUMS)
    ]
    rows, cache = [], {}
    for g in soon.itertuples():
        try:
            if g.home_team not in cache:
                lat, lon = STADIUMS[g.home_team]
                cache[g.home_team] = _get(URL.format(lat=lat, lon=lon))["hourly"]
            hourly = cache[g.home_team]
            hour = int(str(g.gametime or "13:00")[:2])
            times = [f"{g.gameday}T{h:02d}:00" for h in (hour, hour + 1, hour + 2) if h < 24]
            idx = [hourly["time"].index(t) for t in times if t in hourly["time"]]
            if not idx:
                continue
            rows.append({
                "game_id": g.game_id,
                "temp": round(sum(hourly["temperature_2m"][i] for i in idx) / len(idx)),
                "wind": round(sum(hourly["wind_speed_10m"][i] for i in idx) / len(idx)),
            })
        except Exception as err:  # noqa: BLE001 - a forecast is a bonus, never a reason to fail
            print(f"  forecast skipped for {g.game_id}: {err}")
    return pd.DataFrame(rows, columns=["game_id", "temp", "wind"])
