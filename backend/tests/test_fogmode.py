"""Unit and integration tests for FogMode risk engine, hysteresis, rerouting, and handlers."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.engine.reroute_finder import find_fallback_services  # noqa: E402
from src.engine.risk_engine import (  # noqa: E402
    compute_transfer_time,
    decide_alert,
    estimate_leg_delay,
    evaluate_connection,
)
from src.handlers.api_handler import handle_request  # noqa: E402
from src.handlers.monitor_handler import run_monitor_sweep  # noqa: E402
from src.storage.repository import LocalJsonRepository  # noqa: E402


def test_transfer_time_increases_for_fob_and_mobility() -> None:
    same_pf = compute_transfer_time("CNB", "2", "2", mobility_profile="standard", fog_severity=0.4)
    cross_fob = compute_transfer_time("CNB", "1", "8", mobility_profile="standard", fog_severity=0.4)
    elderly_fob = compute_transfer_time("CNB", "1", "8", mobility_profile="elderly_assisted", fog_severity=0.8)

    assert same_pf.same_concourse is True
    assert same_pf.fob_crossing_min == 0.0
    assert cross_fob.same_concourse is False
    assert cross_fob.fob_crossing_min > 0.0
    assert cross_fob.total_required_min > same_pf.total_required_min
    assert elderly_fob.total_required_min > cross_fob.total_required_min


def test_patchy_telemetry_widens_uncertainty_and_adds_fog_drift() -> None:
    fresh = estimate_leg_delay(20, minutes_since_update=4, fog_severity=0.85, signal_quality="good")
    blackout = estimate_leg_delay(20, minutes_since_update=48, fog_severity=0.85, signal_quality="patchy")

    assert fresh.staleness_label == "FRESH"
    assert blackout.staleness_label == "BLACKOUT"
    assert blackout.expected_delay_min > fresh.expected_delay_min
    assert blackout.std_dev_min > fresh.std_dev_min
    assert blackout.p95_delay_min > blackout.expected_delay_min


def test_alert_hysteresis_suppresses_marginal_fresh_watch_and_cooldown_repeats() -> None:
    # Borderline WATCH with fresh telemetry (>72%) should be held to prevent flapping
    marginal = decide_alert(
        new_risk_level="WATCH",
        catch_probability=0.76,
        previous_alert_level="SAFE",
        minutes_since_last_alert=None,
        leg1_staleness_label="FRESH",
    )
    assert marginal.should_notify is False
    assert marginal.suppressed_by_hysteresis is True

    # Same catch odds under PATCHY telemetry should notify
    patchy_watch = decide_alert(
        new_risk_level="WATCH",
        catch_probability=0.76,
        previous_alert_level="SAFE",
        minutes_since_last_alert=None,
        leg1_staleness_label="PATCHY",
    )
    assert patchy_watch.should_notify is True

    # Repeat alert within cooldown at same level should be suppressed
    cooldown = decide_alert(
        new_risk_level="AT_RISK",
        catch_probability=0.35,
        previous_alert_level="AT_RISK",
        minutes_since_last_alert=4.0,
        leg1_staleness_label="PATCHY",
    )
    assert cooldown.should_notify is False
    assert cooldown.cooldown_remaining_min > 0

    # Escalation to MISSED overrides cooldown immediately
    escalation = decide_alert(
        new_risk_level="MISSED",
        catch_probability=0.08,
        previous_alert_level="AT_RISK",
        minutes_since_last_alert=4.0,
        leg1_staleness_label="BLACKOUT",
    )
    assert escalation.should_notify is True
    assert escalation.alert_severity == "CRITICAL"


def test_connection_evaluation_and_fallback_rerouting() -> None:
    trip = {
        "trip_id": "t-1",
        "passenger_name": "Rahul",
        "origin": "NDLS",
        "junction": "CNB",
        "destination": "PNBE",
        "mobility_profile": "heavy_luggage",
        "leg1": {
            "train_number": "12302",
            "train_name": "Howrah Rajdhani",
            "scheduled_dep_min": 1010,
            "scheduled_arr_min": 1300,
            "arrival_platform": "2",
        },
        "leg2": {
            "train_number": "12310",
            "train_name": "Tejas Rajdhani",
            "scheduled_dep_min": 1355,
            "scheduled_arr_min": 1730,
            "departure_platform": "6",
        },
    }
    eval_res = evaluate_connection(
        trip=trip,
        leg1_telemetry={"reported_delay_min": 42, "minutes_since_update": 40, "fog_severity": 0.9, "signal_quality": "patchy"},
        leg2_telemetry={"reported_delay_min": 4, "minutes_since_update": 8, "fog_severity": 0.7, "signal_quality": "good"},
    )
    assert eval_res.risk_level in ("AT_RISK", "MISSED")
    assert eval_res.catch_probability < 0.30

    fallbacks = find_fallback_services(
        junction_code="CNB",
        destination_code="PNBE",
        current_leg2_train="12310",
        estimated_leg1_arrival_min=eval_res.estimated_leg1_arrival_min,
        arrival_platform="2",
        mobility_profile="heavy_luggage",
        fog_severity=0.9,
    )
    assert len(fallbacks) >= 2
    assert all(f["train_number"] != "12310" for f in fallbacks)
    assert all(f["buffer_after_transfer_min"] >= -3.0 for f in fallbacks)


def test_api_handler_and_eventbridge_sweep_end_to_end(tmp_path: Path) -> None:
    repo = LocalJsonRepository(state_path=str(tmp_path / "state.json"))

    # Listing trips bootstraps default demo scenario
    res = handle_request("GET", "/api/trips", {}, {}, repo=repo)
    assert res["statusCode"] == 200
    trips = json.loads(res["body"])["trips"]
    assert len(trips) == 1
    trip_id = trips[0]["trip_id"]

    # Simulate worsened fog blackout -> escalates and records SNS alert
    sim_res = handle_request(
        "POST",
        f"/api/trips/{trip_id}/simulate",
        {
            "leg1_telemetry": {
                "reported_delay_min": 55,
                "minutes_since_update": 50,
                "fog_severity": 0.92,
                "signal_quality": "patchy",
                "last_station": "Aligarh Jn",
            },
            "reset_cooldown": True,
        },
        {},
        repo=repo,
    )
    assert sim_res["statusCode"] == 200
    sim_data = json.loads(sim_res["body"])
    assert sim_data["trip"]["latest_evaluation"]["risk_level"] == "MISSED"
    assert len(sim_data["trip"]["latest_fallbacks"]) >= 1

    # EventBridge sweep runs cleanly across active trips
    sweep = run_monitor_sweep(repo=repo, source="test.eventbridge")
    assert sweep["trips_evaluated"] == 1
    alerts = repo.list_alerts(trip_id=trip_id)
    assert len(alerts) >= 1


def test_sns_subscribe_inspector_and_weather_sync(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from src.handlers import api_handler

    repo = LocalJsonRepository(state_path=str(tmp_path / "state.json"))
    trips = json.loads(handle_request("GET", "/api/trips", {}, {}, repo=repo)["body"])["trips"]
    trip_id = trips[0]["trip_id"]

    # Mock live weather response so tests never depend on external network
    monkeypatch.setattr(
        api_handler,
        "fetch_station_fog_weather",
        lambda code, timeout_sec=3.0: {
            "station_code": code,
            "station_name": "Kanpur Central",
            "source": "open-meteo-live",
            "temperature_c": 7.5,
            "visibility_m": 180,
            "weather_code": 45,
            "cloud_cover_pct": 92,
            "fog_severity": 0.94,
            "condition_label": "Dense Fog",
            "fetched_at": "2026-12-17T06:00:00+00:00",
        },
    )

    sync_res = handle_request("POST", "/api/weather/sync", {"trip_id": trip_id}, {}, repo=repo)
    assert sync_res["statusCode"] == 200
    sync_body = json.loads(sync_res["body"])
    assert sync_body["weather"]["fog_severity"] == 0.94
    assert sync_body["trip"]["latest_telemetry"]["leg1"]["fog_severity"] == 0.94

    bad_sub = handle_request("POST", "/api/alerts/subscribe", {"email": "invalid"}, {}, repo=repo)
    assert bad_sub["statusCode"] == 400

    sub_res = handle_request("POST", "/api/alerts/subscribe", {"email": "rahul@example.com"}, {}, repo=repo)
    assert sub_res["statusCode"] == 200
    assert json.loads(sub_res["body"])["subscription"]["email"] == "rahul@example.com"

    insp_res = handle_request("GET", "/api/aws/inspector", {}, {}, repo=repo)
    assert insp_res["statusCode"] == 200
    insp_body = json.loads(insp_res["body"])
    assert insp_body["tables"]["FogModeTrips"] == 1
    assert len(insp_body["sns"]["subscribers"]) == 1
    assert "strands" in insp_body


def test_one_click_reroute_switches_leg2_and_recovers_odds(tmp_path: Path) -> None:
    repo = LocalJsonRepository(state_path=str(tmp_path / "state.json"))
    trips = json.loads(handle_request("GET", "/api/trips", {}, {}, repo=repo)["body"])["trips"]
    trip = trips[0]
    assert trip["latest_evaluation"]["risk_level"] == "MISSED"

    top_fallback = trip["latest_fallbacks"][0]["train_number"]
    reroute_res = handle_request(
        "POST",
        f"/api/trips/{trip['trip_id']}/reroute",
        {"train_number": top_fallback},
        {},
        repo=repo,
    )
    assert reroute_res["statusCode"] == 200
    updated_trip = json.loads(reroute_res["body"])["trip"]
    assert updated_trip["leg2"]["train_number"] == top_fallback
    assert updated_trip["latest_evaluation"]["risk_level"] == "SAFE"
    assert updated_trip["latest_evaluation"]["catch_probability"] > 0.85
