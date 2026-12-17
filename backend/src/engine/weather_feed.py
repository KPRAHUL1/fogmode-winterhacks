"""Real-time winter fog & visibility feed using Open-Meteo with offline corridor fallback."""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from typing import Any

from src.data.indian_winter_network import get_station


def _visibility_to_fog_severity(visibility_m: float, weather_code: int, cloud_cover: float) -> float:
    """Map meteorological visibility (meters) and WMO fog codes (45/48) to [0.0, 1.0] fog severity."""
    # WMO 45 = Fog, 48 = Depositing rime fog
    if weather_code in (45, 48):
        base = 0.86
    elif visibility_m <= 200:
        base = 0.94
    elif visibility_m <= 500:
        base = 0.82
    elif visibility_m <= 1200:
        base = 0.66
    elif visibility_m <= 2500:
        base = 0.45
    elif visibility_m <= 5000:
        base = 0.25
    else:
        base = 0.12

    # Slight modulation from low-visibility haze / overcast morning
    if cloud_cover >= 80 and visibility_m <= 3000:
        base = min(0.96, base + 0.06)
    return round(max(0.05, min(0.98, base)), 2)


def fetch_station_fog_weather(station_code: str, timeout_sec: float = 3.0) -> dict[str, Any]:
    """
    Fetch current winter visibility, temperature, and derived fog severity from Open-Meteo.
    Falls back cleanly to corridor seasonal baseline if network access is unavailable.
    """
    station = get_station(station_code)
    lat, lon = station.get("coordinates", [26.4539, 80.3512])
    url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        f"&current=temperature_2m,visibility,weather_code,cloud_cover"
        f"&timezone=Asia%2FKolkata"
    )

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "FogMode-WinterHacks/1.0"})
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        current = payload.get("current") or {}
        vis_m = float(current.get("visibility", 1200.0))
        temp_c = float(current.get("temperature_2m", 9.5))
        wmo = int(current.get("weather_code", 0))
        cloud = float(current.get("cloud_cover", 40.0))
        severity = _visibility_to_fog_severity(vis_m, wmo, cloud)
        return {
            "station_code": station["code"],
            "station_name": station["name"],
            "source": "open-meteo-live",
            "temperature_c": round(temp_c, 1),
            "visibility_m": round(vis_m),
            "weather_code": wmo,
            "cloud_cover_pct": round(cloud),
            "fog_severity": severity,
            "condition_label": (
                "Dense Fog" if severity >= 0.78 else ("Moderate Fog/Mist" if severity >= 0.45 else "Clear / Light Haze")
            ),
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        baseline = float(station.get("default_fog_severity", 0.65))
        est_vis = int(max(150, round(3500 * (1.0 - baseline))))
        return {
            "station_code": station["code"],
            "station_name": station["name"],
            "source": "winter-corridor-baseline",
            "temperature_c": 8.4,
            "visibility_m": est_vis,
            "weather_code": 45 if baseline >= 0.7 else 2,
            "cloud_cover_pct": 75,
            "fog_severity": round(baseline, 2),
            "condition_label": "Dense Winter Baseline" if baseline >= 0.7 else "Moderate Winter Baseline",
            "fallback_reason": type(exc).__name__,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
