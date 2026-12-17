"""Fallback service finder for missed or at-risk winter train connections."""

from __future__ import annotations

from typing import Any

from src.data.indian_winter_network import TRAIN_SERVICES, format_minutes_ist
from src.engine.risk_engine import compute_transfer_time


def find_fallback_services(
    junction_code: str,
    destination_code: str,
    current_leg2_train: str,
    estimated_leg1_arrival_min: float,
    arrival_platform: str = "1",
    mobility_profile: str = "standard",
    fog_severity: float = 0.65,
    max_options: int = 4,
) -> list[dict[str, Any]]:
    """
    Find and rank viable next trains from `junction_code` to `destination_code`
    given the passenger's estimated Leg 1 arrival time and station transfer requirements.
    """
    jct = (junction_code or "").strip().upper()
    dest = (destination_code or "").strip().upper()
    cur_train = str(current_leg2_train or "").strip()

    candidates: list[dict[str, Any]] = []
    for svc in TRAIN_SERVICES:
        if svc["origin"] != jct or svc["destination"] != dest:
            continue
        if svc["train_number"] == cur_train:
            continue

        dep_min = float(svc["scheduled_dep_min"])
        transfer = compute_transfer_time(
            junction_code=jct,
            arrival_platform=arrival_platform,
            departure_platform=svc.get("default_platform", "1"),
            mobility_profile=mobility_profile,
            fog_severity=fog_severity,
        )

        # Must allow at least 75% of required transfer time (or show slightly tight options up to -5m)
        raw_wait = round(dep_min - estimated_leg1_arrival_min, 1)
        effective_buffer = round(raw_wait - transfer.total_required_min, 1)
        if effective_buffer < -3.0:
            continue

        # Score balances earlier departure, positive safety buffer, and winter fog reliability
        reliability = float(svc.get("fog_reliability", 0.60))
        wait_penalty = max(0.0, raw_wait) * 0.12
        safety_bonus = min(35.0, max(0.0, effective_buffer)) * 0.7
        reliability_bonus = reliability * 30.0
        tight_penalty = 20.0 if effective_buffer < 5.0 else 0.0
        score = round(50.0 + safety_bonus + reliability_bonus - wait_penalty - tight_penalty, 1)

        if effective_buffer >= 18:
            confidence_tag = "High Catch Odds"
        elif effective_buffer >= 5:
            confidence_tag = "Viable Buffer"
        else:
            confidence_tag = "Tight Transfer"

        candidates.append(
            {
                "train_number": svc["train_number"],
                "train_name": svc["train_name"],
                "train_class": svc.get("train_class", "Express"),
                "origin": svc["origin"],
                "destination": svc["destination"],
                "departure_min": dep_min,
                "departure_str": format_minutes_ist(dep_min),
                "arrival_str": format_minutes_ist(svc["scheduled_arr_min"]),
                "departure_platform": svc.get("default_platform", "TBD"),
                "wait_after_leg1_min": raw_wait,
                "required_transfer_min": transfer.total_required_min,
                "buffer_after_transfer_min": effective_buffer,
                "fog_reliability": reliability,
                "seat_hint": svc.get("seat_hint", "Check IRCTC current booking"),
                "confidence_tag": confidence_tag,
                "rank_score": score,
            }
        )

    candidates.sort(key=lambda c: (-c["rank_score"], c["departure_min"]))
    return candidates[:max_options]
