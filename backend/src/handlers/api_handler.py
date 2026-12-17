"""API Gateway HTTP Lambda handler for FogMode."""

from __future__ import annotations

import json
import os
import uuid
from typing import Any

from src.data.indian_winter_network import DEMO_SCENARIOS, STATIONS, TRAIN_SERVICES
from src.engine.advisory_agent import STRANDS_AVAILABLE
from src.engine.weather_feed import fetch_station_fog_weather
from src.handlers.monitor_handler import evaluate_and_persist_trip, run_monitor_sweep
from src.storage.repository import get_repository


def _response(status_code: int, body: Any) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        },
        "body": json.dumps(body),
    }


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def _bootstrap_default_scenario(repo: Any) -> None:
    """Seed the primary Kanban/Kanpur winter fog scenario once when no trips exist."""
    if repo.list_trips():
        return
    load_scenario_by_id(repo, DEMO_SCENARIOS[0]["scenario_id"])


def load_scenario_by_id(repo: Any, scenario_id: str) -> dict[str, Any] | None:
    """Create or reset a demo scenario trip + its train telemetry."""
    scenario = next((s for s in DEMO_SCENARIOS if s["scenario_id"] == scenario_id), None)
    if not scenario:
        return None

    trip_spec = scenario["trip"]
    leg1_num = trip_spec["leg1"]["train_number"]
    leg2_num = trip_spec["leg2"]["train_number"]

    repo.upsert_telemetry(leg1_num, scenario["telemetry"]["leg1"])
    repo.upsert_telemetry(leg2_num, scenario["telemetry"]["leg2"])

    trip_record = {
        "trip_id": f"demo-{scenario_id}",
        "status": "ACTIVE",
        "passenger_name": trip_spec["passenger_name"],
        "origin": trip_spec["origin"],
        "junction": trip_spec["junction"],
        "destination": trip_spec["destination"],
        "mobility_profile": trip_spec["mobility_profile"],
        "leg1": dict(trip_spec["leg1"]),
        "leg2": dict(trip_spec["leg2"]),
        "last_alert_level": None,
        "last_alert_at": None,
    }
    saved = repo.save_trip(trip_record)
    outcome = evaluate_and_persist_trip(repo, saved, force_sns_on_notify=True)
    return outcome["trip"]


def handle_request(method: str, path: str, body: dict[str, Any], query: dict[str, Any], repo: Any | None = None) -> dict[str, Any]:
    """Framework-agnostic router used by both AWS Lambda and local HTTP server."""
    active_repo = repo or get_repository()
    clean_path = "/" + path.strip("/") if path else "/"
    method_upper = method.upper()

    if method_upper == "OPTIONS":
        return _response(200, {"ok": True})

    if clean_path in ("/", "/health", "/api/health"):
        return _response(
            200,
            {
                "service": "FogMode API",
                "status": "healthy",
                "storage_backend": os.getenv("STORAGE_BACKEND", "local"),
                "aws_services": ["EventBridge", "Lambda", "DynamoDB", "SNS", "API Gateway", "Strands Agents"],
            },
        )

    if clean_path == "/api/network" and method_upper == "GET":
        return _response(
            200,
            {
                "stations": list(STATIONS.values()),
                "trains": TRAIN_SERVICES,
                "scenarios": DEMO_SCENARIOS,
            },
        )

    if clean_path == "/api/trips" and method_upper == "GET":
        _bootstrap_default_scenario(active_repo)
        trips = active_repo.list_trips()
        return _response(200, {"trips": trips})

    if clean_path == "/api/trips" and method_upper == "POST":
        origin = str(body.get("origin", "")).strip().upper()
        junction = str(body.get("junction", "")).strip().upper()
        destination = str(body.get("destination", "")).strip().upper()
        leg1 = body.get("leg1") or {}
        leg2 = body.get("leg2") or {}

        if not (origin and junction and destination and leg1.get("train_number") and leg2.get("train_number")):
            return _response(400, {"error": "origin, junction, destination, leg1, and leg2 are required."})

        trip_id = body.get("trip_id") or f"trip-{uuid.uuid4().hex[:8]}"
        trip_record = {
            "trip_id": trip_id,
            "status": "ACTIVE",
            "passenger_name": body.get("passenger_name") or "Winter Commuter",
            "origin": origin,
            "junction": junction,
            "destination": destination,
            "mobility_profile": body.get("mobility_profile", "standard"),
            "leg1": {
                "train_number": str(leg1["train_number"]),
                "train_name": leg1.get("train_name", f"Train {leg1['train_number']}"),
                "scheduled_dep_min": float(leg1.get("scheduled_dep_min", 1010)),
                "scheduled_arr_min": float(leg1.get("scheduled_arr_min", 1300)),
                "arrival_platform": str(leg1.get("arrival_platform", "1")),
            },
            "leg2": {
                "train_number": str(leg2["train_number"]),
                "train_name": leg2.get("train_name", f"Train {leg2['train_number']}"),
                "scheduled_dep_min": float(leg2.get("scheduled_dep_min", 1355)),
                "scheduled_arr_min": float(leg2.get("scheduled_arr_min", 1730)),
                "departure_platform": str(leg2.get("departure_platform", "6")),
            },
            "last_alert_level": None,
            "last_alert_at": None,
        }

        if body.get("leg1_telemetry"):
            active_repo.upsert_telemetry(trip_record["leg1"]["train_number"], body["leg1_telemetry"])
        if body.get("leg2_telemetry"):
            active_repo.upsert_telemetry(trip_record["leg2"]["train_number"], body["leg2_telemetry"])

        saved = active_repo.save_trip(trip_record)
        outcome = evaluate_and_persist_trip(active_repo, saved, force_sns_on_notify=True)
        return _response(201, {"trip": outcome["trip"], "sns_dispatched": outcome["sns_dispatched"]})

    if clean_path.startswith("/api/scenarios/") and clean_path.endswith("/load") and method_upper == "POST":
        parts = clean_path.split("/")
        if len(parts) >= 4:
            scenario_id = parts[3]
            loaded = load_scenario_by_id(active_repo, scenario_id)
            if not loaded:
                return _response(404, {"error": f"Unknown scenario '{scenario_id}'"})
            return _response(200, {"trip": loaded})

    if clean_path.startswith("/api/trips/"):
        parts = clean_path.split("/")
        trip_id = parts[3] if len(parts) >= 4 else ""
        trip = active_repo.get_trip(trip_id)
        if not trip:
            return _response(404, {"error": f"Trip '{trip_id}' not found."})

        if len(parts) == 4 and method_upper == "GET":
            return _response(200, {"trip": trip})

        if len(parts) == 4 and method_upper == "DELETE":
            active_repo.delete_trip(trip_id)
            return _response(200, {"deleted": trip_id})

        if len(parts) == 5 and parts[4] == "simulate" and method_upper == "POST":
            # Update telemetry / platform / mobility overrides and re-evaluate immediately
            if "leg1_telemetry" in body:
                active_repo.upsert_telemetry(trip["leg1"]["train_number"], body["leg1_telemetry"])
            if "leg2_telemetry" in body:
                active_repo.upsert_telemetry(trip["leg2"]["train_number"], body["leg2_telemetry"])
            if "arrival_platform" in body:
                trip["leg1"]["arrival_platform"] = str(body["arrival_platform"])
            if "departure_platform" in body:
                trip["leg2"]["departure_platform"] = str(body["departure_platform"])
            if "mobility_profile" in body:
                trip["mobility_profile"] = str(body["mobility_profile"])
            if body.get("reset_cooldown"):
                trip["last_alert_at"] = None

            outcome = evaluate_and_persist_trip(active_repo, trip, force_sns_on_notify=True)
            return _response(200, outcome)

        if len(parts) == 5 and parts[4] == "reroute" and method_upper == "POST":
            target_train = str(body.get("train_number", "")).strip()
            svc = next(
                (
                    s
                    for s in TRAIN_SERVICES
                    if s["train_number"] == target_train
                    and s["origin"] == trip["junction"]
                    and s["destination"] == trip["destination"]
                ),
                None,
            )
            if not svc:
                return _response(404, {"error": f"Fallback service '{target_train}' not found for {trip['junction']}→{trip['destination']}."})

            trip["leg2"] = {
                "train_number": svc["train_number"],
                "train_name": svc["train_name"],
                "scheduled_dep_min": float(svc["scheduled_dep_min"]),
                "scheduled_arr_min": float(svc["scheduled_arr_min"]),
                "departure_platform": str(svc.get("default_platform", "1")),
            }
            if not active_repo.get_telemetry(svc["train_number"]):
                active_repo.upsert_telemetry(
                    svc["train_number"],
                    {
                        "reported_delay_min": 4,
                        "minutes_since_update": 5,
                        "fog_severity": 0.65,
                        "signal_quality": "good",
                        "last_station": trip["junction"],
                    },
                )
            trip["last_alert_at"] = None
            outcome = evaluate_and_persist_trip(active_repo, trip, force_sns_on_notify=True)
            return _response(200, outcome)

    if clean_path == "/api/alerts" and method_upper == "GET":
        trip_id = query.get("trip_id")
        return _response(200, {"alerts": active_repo.list_alerts(trip_id=trip_id)})

    if clean_path == "/api/alerts/subscribe" and method_upper == "POST":
        email = str(body.get("email", "")).strip()
        if "@" not in email or "." not in email:
            return _response(400, {"error": "Valid email address is required."})
        sub = active_repo.subscribe_email(email)
        return _response(200, {"subscription": sub})

    if clean_path.startswith("/api/weather/") and method_upper == "GET":
        station_code = clean_path.split("/")[-1]
        weather = fetch_station_fog_weather(station_code)
        return _response(200, {"weather": weather})

    if clean_path == "/api/weather/sync" and method_upper == "POST":
        trip_id = str(body.get("trip_id", "")).strip()
        trip = active_repo.get_trip(trip_id) if trip_id else None
        if not trip:
            return _response(404, {"error": f"Trip '{trip_id}' not found."})
        weather = fetch_station_fog_weather(trip["junction"])
        leg1_num = trip["leg1"]["train_number"]
        existing_tel = active_repo.get_telemetry(leg1_num) or {
            "reported_delay_min": 20,
            "minutes_since_update": 15,
            "signal_quality": "patchy",
            "last_station": trip["origin"],
        }
        updated_tel = {**existing_tel, "fog_severity": weather["fog_severity"]}
        active_repo.upsert_telemetry(leg1_num, updated_tel)
        outcome = evaluate_and_persist_trip(active_repo, trip, force_sns_on_notify=True)
        return _response(200, {"weather": weather, "trip": outcome["trip"], "sns_dispatched": outcome["sns_dispatched"]})

    if clean_path == "/api/aws/inspector" and method_upper == "GET":
        snapshot = active_repo.get_inspector_snapshot()
        snapshot["strands"] = {
            "sdk_installed": STRANDS_AVAILABLE,
            "tool_name": "summarize_station_transfer",
            "mode": "strands-agents-bedrock" if os.getenv("ENABLE_STRANDS_LLM", "false").lower() == "true" else "strands-agents-hybrid",
        }
        return _response(200, snapshot)

    if clean_path == "/api/monitor/tick" and method_upper == "POST":
        summary = run_monitor_sweep(active_repo, source="manual.eventbridge.tick")
        return _response(200, summary)

    if clean_path == "/api/monitor/ticks" and method_upper == "GET":
        return _response(200, {"ticks": active_repo.list_ticks()})

    return _response(404, {"error": f"Route {method_upper} {clean_path} not found."})


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """AWS API Gateway HTTP API (v2) & REST API (v1) compatible Lambda entry point."""
    req_ctx = event.get("requestContext") or {}
    http_info = req_ctx.get("http") or {}
    method = http_info.get("method") or event.get("httpMethod") or "GET"
    path = event.get("rawPath") or event.get("path") or "/"
    query = event.get("queryStringParameters") or {}
    body = _parse_body(event)
    return handle_request(method=method, path=path, body=body, query=query)
