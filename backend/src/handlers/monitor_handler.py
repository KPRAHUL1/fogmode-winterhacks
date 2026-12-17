"""EventBridge scheduled Lambda handler for FogMode trip evaluation & SNS alerting."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from src.data.indian_winter_network import get_station
from src.engine.advisory_agent import generate_commuter_briefing
from src.engine.reroute_finder import find_fallback_services
from src.engine.risk_engine import evaluate_connection
from src.storage.repository import get_repository


def _minutes_since_iso(ts: str | None) -> float | None:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        delta = datetime.now(timezone.utc) - dt
        return max(0.0, delta.total_seconds() / 60.0)
    except Exception:
        return None


def evaluate_and_persist_trip(
    repo: Any,
    trip: dict[str, Any],
    force_sns_on_notify: bool = True,
) -> dict[str, Any]:
    """Evaluate a single trip against current telemetry, update DynamoDB, and dispatch SNS if warranted."""
    leg1_num = trip["leg1"]["train_number"]
    leg2_num = trip["leg2"]["train_number"]
    jct_fog = get_station(trip["junction"])["default_fog_severity"]

    tel1 = repo.get_telemetry(leg1_num) or {
        "train_number": leg1_num,
        "reported_delay_min": 0,
        "minutes_since_update": 5,
        "fog_severity": jct_fog,
        "signal_quality": "good",
        "last_station": trip["origin"],
    }
    tel2 = repo.get_telemetry(leg2_num) or {
        "train_number": leg2_num,
        "reported_delay_min": 0,
        "minutes_since_update": 5,
        "fog_severity": jct_fog * 0.85,
        "signal_quality": "good",
        "last_station": trip["junction"],
    }

    prev_alert_level = trip.get("last_alert_level")
    mins_since_alert = _minutes_since_iso(trip.get("last_alert_at"))

    evaluation = evaluate_connection(
        trip=trip,
        leg1_telemetry=tel1,
        leg2_telemetry=tel2,
        previous_alert_level=prev_alert_level,
        minutes_since_last_alert=mins_since_alert,
    ).to_dict()

    fallbacks = find_fallback_services(
        junction_code=trip["junction"],
        destination_code=trip["destination"],
        current_leg2_train=leg2_num,
        estimated_leg1_arrival_min=evaluation["estimated_leg1_arrival_min"],
        arrival_platform=trip["leg1"].get("arrival_platform", "1"),
        mobility_profile=trip.get("mobility_profile", "standard"),
        fog_severity=float(tel1.get("fog_severity", jct_fog)),
    )

    briefing = generate_commuter_briefing(trip, evaluation, fallbacks)

    sns_receipt = None
    alert_decision = evaluation["alert_decision"]
    if force_sns_on_notify and alert_decision["should_notify"]:
        subject = f"[FogMode {evaluation['risk_level']}] {trip['origin']}→{trip['junction']}→{trip['destination']}"
        sns_payload = {
            "trip_id": trip["trip_id"],
            "passenger_name": trip.get("passenger_name", "Commuter"),
            "risk_level": evaluation["risk_level"],
            "catch_probability": evaluation["catch_probability"],
            "expected_margin_min": evaluation["expected_margin_min"],
            "headline": briefing["headline"],
            "recommended_action": briefing["recommended_action"],
            "top_fallback": fallbacks[0] if fallbacks else None,
        }
        sns_receipt = repo.publish_sns(
            subject=subject,
            message=json.dumps(sns_payload, indent=2),
            attributes={
                "risk_level": evaluation["risk_level"],
                "junction": trip["junction"],
            },
        )
        repo.record_alert(
            {
                "trip_id": trip["trip_id"],
                "risk_level": evaluation["risk_level"],
                "severity": alert_decision["alert_severity"],
                "reason": alert_decision["reason"],
                "headline": briefing["headline"],
                "recommended_action": briefing["recommended_action"],
                "catch_probability": evaluation["catch_probability"],
                "expected_margin_min": evaluation["expected_margin_min"],
                "sns_receipt": sns_receipt,
            }
        )
        trip["last_alert_level"] = evaluation["risk_level"]
        trip["last_alert_at"] = datetime.now(timezone.utc).isoformat()
    elif evaluation["risk_level"] == "SAFE" and trip.get("last_alert_level") in ("AT_RISK", "MISSED", "WATCH"):
        trip["last_alert_level"] = "SAFE"

    trip["latest_evaluation"] = evaluation
    trip["latest_fallbacks"] = fallbacks
    trip["latest_briefing"] = briefing
    trip["latest_telemetry"] = {"leg1": tel1, "leg2": tel2}
    saved = repo.save_trip(trip)
    return {
        "trip": saved,
        "sns_dispatched": sns_receipt is not None,
        "sns_receipt": sns_receipt,
    }


def run_monitor_sweep(repo: Any | None = None, source: str = "aws.events") -> dict[str, Any]:
    """Evaluate all ACTIVE trips; invoked by EventBridge every 5m or via manual trigger."""
    active_repo = repo or get_repository()
    trips = active_repo.list_trips(status="ACTIVE")
    results = []
    alerts_sent = 0
    for trip in trips:
        outcome = evaluate_and_persist_trip(active_repo, trip, force_sns_on_notify=True)
        if outcome["sns_dispatched"]:
            alerts_sent += 1
        results.append(
            {
                "trip_id": trip["trip_id"],
                "risk_level": outcome["trip"]["latest_evaluation"]["risk_level"],
                "catch_probability": outcome["trip"]["latest_evaluation"]["catch_probability"],
                "sns_dispatched": outcome["sns_dispatched"],
            }
        )

    summary = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": source,
        "trips_evaluated": len(trips),
        "alerts_sent": alerts_sent,
        "results": results,
    }
    active_repo.record_tick(summary)
    return summary


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """AWS Lambda entry point for EventBridge scheduled events."""
    source = (event or {}).get("source", "aws.events")
    summary = run_monitor_sweep(source=source)
    return {
        "statusCode": 200,
        "body": json.dumps(summary),
    }
