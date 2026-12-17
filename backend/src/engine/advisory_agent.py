"""AWS Strands Agents commuter briefing generator with offline deterministic fallback."""

from __future__ import annotations

import os
from typing import Any

from src.data.indian_winter_network import get_station

try:
    from strands import Agent, tool  # type: ignore

    STRANDS_AVAILABLE = True
except Exception:  # pragma: no cover - optional runtime fallback
    STRANDS_AVAILABLE = False
    Agent = None  # type: ignore

    def tool(fn):  # type: ignore
        return fn


@tool
def summarize_station_transfer(junction_code: str, required_min: float, explanation: str) -> str:
    """Summarize junction platform transfer conditions for a winter rail commuter."""
    station = get_station(junction_code)
    return f"{station['name']} ({station['code']}): {required_min:.0f} min transfer — {explanation}"


def _build_deterministic_briefing(
    trip: dict[str, Any],
    evaluation: dict[str, Any],
    fallbacks: list[dict[str, Any]],
) -> dict[str, Any]:
    """Generate a crisp, structured commuter action briefing without external LLM calls."""
    risk = evaluation["risk_level"]
    catch_pct = round(evaluation["catch_probability"] * 100)
    junction_name = get_station(trip["junction"])["name"]
    leg1 = trip["leg1"]
    leg2 = trip["leg2"]
    margin = evaluation["expected_margin_min"]
    staleness = evaluation["leg1_estimate"]["staleness_label"]
    stale_min = int(evaluation["leg1_estimate"]["minutes_since_update"])
    transfer_min = evaluation["transfer"]["total_required_min"]

    top_alt = fallbacks[0] if fallbacks else None

    if risk == "SAFE":
        headline = f"On track for {leg2['train_number']} at {junction_name} ({catch_pct}% catch odds)"
        action = (
            f"Stay on {leg1['train_number']}. Even with {transfer_min:.0f}m needed to reach "
            f"PF {leg2['departure_platform']}, you have +{margin:.0f}m cushion before "
            f"{evaluation['estimated_leg2_departure_str']}."
        )
    elif risk == "WATCH":
        headline = f"Watch closely: {leg1['train_number']} telemetry is {staleness.lower()} ({stale_min}m old)"
        alt_note = (
            f" Keep {top_alt['train_number']} ({top_alt['train_name']} at {top_alt['departure_str']}) on standby."
            if top_alt
            else ""
        )
        action = (
            f"Hold seat for now, but prepare luggage early before {junction_name} "
            f"(transfer requires {transfer_min:.0f}m to PF {leg2['departure_platform']}).{alt_note}"
        )
    elif risk == "AT_RISK":
        headline = f"Connection at risk ({catch_pct}% odds) — prepare backup at {junction_name}"
        if top_alt:
            action = (
                f"With {margin:+.0f}m margin and {stale_min}m-old fog telemetry, you may miss {leg2['train_number']}. "
                f"Check {top_alt['train_number']} {top_alt['train_name']} departing {top_alt['departure_str']} "
                f"from PF {top_alt['departure_platform']} ({top_alt['seat_hint']})."
            )
        else:
            action = (
                f"Connection margin is {margin:+.0f}m with {transfer_min:.0f}m station transfer. "
                f"Coordinate at {junction_name} enquiry counter for next onward express."
            )
    else:  # MISSED
        headline = f"Likely missed {leg2['train_number']} at {junction_name} — switch plan now"
        if top_alt:
            action = (
                f"Leg 1 is projected at {evaluation['estimated_leg1_arrival_str']} (deficit {abs(margin):.0f}m). "
                f"Board fallback {top_alt['train_number']} {top_alt['train_name']} at {top_alt['departure_str']} "
                f"(PF {top_alt['departure_platform']}, +{top_alt['buffer_after_transfer_min']:.0f}m buffer, {top_alt['seat_hint']})."
            )
        else:
            action = (
                f"Projected arrival {evaluation['estimated_leg1_arrival_str']} misses {leg2['train_number']}. "
                f"Request onward endorsement or book next corridor train at {junction_name}."
            )

    return {
        "engine": "strands-agents-hybrid" if STRANDS_AVAILABLE else "deterministic-advisory",
        "strands_sdk_installed": STRANDS_AVAILABLE,
        "live_llm_used": False,
        "headline": headline,
        "recommended_action": action,
        "checklist": [
            f"Verify PF {leg1['arrival_platform']} → PF {leg2['departure_platform']} transfer ({transfer_min:.0f}m).",
            f"Telemetry status: {staleness} ({stale_min}m since last ping).",
            f"Fallback ready: {top_alt['train_number']} at {top_alt['departure_str']}" if top_alt else "Monitor EventBridge 5m ticks.",
        ],
    }


def generate_commuter_briefing(
    trip: dict[str, Any],
    evaluation: dict[str, Any],
    fallbacks: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Generate a commuter briefing using AWS Strands Agents when `ENABLE_STRANDS_LLM=true`
    is configured with Bedrock credentials, falling back cleanly to deterministic Strands logic.
    """
    base = _build_deterministic_briefing(trip, evaluation, fallbacks)

    if os.getenv("ENABLE_STRANDS_LLM", "false").lower() == "true" and STRANDS_AVAILABLE:
        try:  # pragma: no cover - requires live Bedrock credentials
            agent = Agent(
                tools=[summarize_station_transfer],
                system_prompt=(
                    "You are FogMode, a concise Indian Railways winter fog travel assistant. "
                    "Give a 2-sentence actionable recommendation based strictly on the computed risk and fallback trains."
                ),
            )
            prompt = (
                f"Trip: {trip['origin']} -> {trip['junction']} -> {trip['destination']}. "
                f"Risk: {evaluation['risk_level']} ({round(evaluation['catch_probability'] * 100)}% catch). "
                f"Margin: {evaluation['expected_margin_min']} min. "
                f"Top fallback: {fallbacks[0] if fallbacks else 'None'}."
            )
            result = agent(prompt)
            text = str(result).strip()
            if text:
                base["recommended_action"] = text
                base["live_llm_used"] = True
                base["engine"] = "strands-agents-bedrock"
        except Exception:
            # Keep deterministic output cleanly if Bedrock credentials are unavailable
            pass

    return base
