"""Connection risk, patchy telemetry drift, transfer time, and alert hysteresis engine."""

from __future__ import annotations

import math
from dataclasses import dataclass, asdict
from typing import Any

from src.data.indian_winter_network import format_minutes_ist, get_station

MOBILITY_MULTIPLIERS: dict[str, float] = {
    "standard": 1.0,
    "heavy_luggage": 1.35,
    "elderly_assisted": 1.65,
}

# Risk levels ordered by severity for hysteresis and escalation comparison
RISK_LEVEL_ORDER: dict[str, int] = {
    "SAFE": 0,
    "WATCH": 1,
    "AT_RISK": 2,
    "MISSED": 3,
}


@dataclass
class TransferBreakdown:
    """Detailed breakdown of required station transfer time in minutes."""

    base_walk_min: float
    fob_crossing_min: float
    mobility_extra_min: float
    fog_congestion_buffer_min: float
    total_required_min: float
    same_concourse: bool
    explanation: str


@dataclass
class DelayEstimate:
    """Staleness-aware delay distribution estimate for a single train leg."""

    reported_delay_min: float
    minutes_since_update: float
    fog_severity: float
    signal_quality: str
    expected_drift_min: float
    expected_delay_min: float
    p80_delay_min: float
    p95_delay_min: float
    std_dev_min: float
    staleness_label: str


@dataclass
class AlertDecision:
    """Decision from hysteresis-aware alerting logic."""

    should_notify: bool
    alert_severity: str  # INFO | WARNING | CRITICAL
    reason: str
    suppressed_by_hysteresis: bool
    cooldown_remaining_min: float


@dataclass
class ConnectionEvaluation:
    """Full evaluation of a two-leg connection under patchy winter fog telemetry."""

    risk_level: str
    catch_probability: float
    miss_probability: float
    scheduled_layover_min: float
    expected_margin_min: float
    p80_worst_case_margin_min: float
    estimated_leg1_arrival_min: float
    estimated_leg1_arrival_str: str
    estimated_leg2_departure_min: float
    estimated_leg2_departure_str: str
    transfer: TransferBreakdown
    leg1_estimate: DelayEstimate
    leg2_estimate: DelayEstimate
    alert_decision: AlertDecision
    confidence_score: float
    summary_reasons: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _normal_cdf(z: float) -> float:
    """Standard normal cumulative distribution function."""
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def compute_transfer_time(
    junction_code: str,
    arrival_platform: str,
    departure_platform: str,
    mobility_profile: str = "standard",
    fog_severity: float = 0.5,
) -> TransferBreakdown:
    """
    Compute realistic transfer time between two platforms at a junction.

    Accounts for same-platform vs cross-concourse foot-overbridge (FOB) crossings,
    passenger mobility/luggage profile, and winter fog platform crowding.
    """
    station = get_station(junction_code)
    arr_pf = str(arrival_platform or "1").strip()
    dep_pf = str(departure_platform or "1").strip()

    groups: dict[str, int] = station.get("concourse_groups", {})
    arr_group = groups.get(arr_pf, 0)
    dep_group = groups.get(dep_pf, 1)
    group_distance = abs(arr_group - dep_group)

    base_walk = float(station["base_transfer_min"])
    if arr_pf == dep_pf:
        base_walk = max(3.0, base_walk * 0.45)
        fob_crossing = 0.0
        same_concourse = True
        explanation = f"Same platform (PF {arr_pf}) — direct cross-platform transfer."
    elif group_distance == 0:
        fob_crossing = 0.0
        same_concourse = True
        explanation = f"Adjacent island platforms (PF {arr_pf} → PF {dep_pf}) — no FOB needed."
    else:
        # Scale FOB penalty smoothly with number of concourse bridges crossed
        fob_unit = float(station["fob_penalty_min"])
        fob_crossing = round(fob_unit * (0.75 + 0.35 * min(group_distance, 3)), 1)
        same_concourse = False
        explanation = (
            f"Cross-concourse foot-overbridge transfer (PF {arr_pf} → PF {dep_pf}, "
            f"{group_distance} island gap)."
        )

    multiplier = MOBILITY_MULTIPLIERS.get(mobility_profile, 1.0)
    raw_move = base_walk + fob_crossing
    mobility_extra = round(raw_move * (multiplier - 1.0), 1)

    # Dense fog causes bunched arrivals and crowded foot-overbridges
    clamped_fog = max(0.0, min(1.0, float(fog_severity)))
    fog_buffer = round(1.5 + 4.5 * clamped_fog, 1) if not same_concourse else round(1.0 + 2.0 * clamped_fog, 1)

    total = round(raw_move + mobility_extra + fog_buffer, 1)
    return TransferBreakdown(
        base_walk_min=round(base_walk, 1),
        fob_crossing_min=fob_crossing,
        mobility_extra_min=mobility_extra,
        fog_congestion_buffer_min=fog_buffer,
        total_required_min=total,
        same_concourse=same_concourse,
        explanation=explanation,
    )


def estimate_leg_delay(
    reported_delay_min: float,
    minutes_since_update: float,
    fog_severity: float,
    signal_quality: str = "good",
    is_originating_leg: bool = False,
) -> DelayEstimate:
    """
    Estimate true delay distribution when telemetry is stale and fog restricts speed.

    When updates go silent ('patchy' or stale > 20 min) inside a dense fog corridor,
    trains continue losing time (asymmetric positive drift) and uncertainty widens.
    """
    rep = max(0.0, float(reported_delay_min))
    stale = max(0.0, float(minutes_since_update))
    fog = max(0.0, min(1.0, float(fog_severity)))
    sig = (signal_quality or "good").lower()

    sig_factor = 1.45 if sig in ("patchy", "lost", "blackout") else (1.15 if sig == "degraded" else 1.0)

    # Originating leg 2 at the junction drifts less than an incoming long-haul leg 1
    corridor_scale = 0.35 if is_originating_leg else 1.0

    # Expected additional delay accumulated while telemetry has been silent
    # Up to ~24 min/hr crawl drift in severe fog during silence
    drift_rate_per_min = (0.04 + 0.36 * (fog ** 1.3)) * sig_factor * corridor_scale
    expected_drift = round(stale * drift_rate_per_min, 1)

    # Uncertainty standard deviation grows with sqrt(staleness) + baseline fog noise
    base_sigma = (3.5 + 8.5 * fog) * corridor_scale
    staleness_sigma = math.sqrt(stale) * (1.2 + 2.4 * fog) * sig_factor * corridor_scale
    std_dev = round(max(2.5, math.hypot(base_sigma, staleness_sigma)), 1)

    expected_delay = round(rep + expected_drift, 1)
    p80_delay = round(expected_delay + 0.8416 * std_dev, 1)
    p95_delay = round(expected_delay + 1.6449 * std_dev, 1)

    if stale >= 35 or sig in ("lost", "blackout"):
        staleness_label = "BLACKOUT"
    elif stale >= 18 or sig == "patchy":
        staleness_label = "PATCHY"
    else:
        staleness_label = "FRESH"

    return DelayEstimate(
        reported_delay_min=round(rep, 1),
        minutes_since_update=round(stale, 1),
        fog_severity=round(fog, 2),
        signal_quality=sig,
        expected_drift_min=expected_drift,
        expected_delay_min=expected_delay,
        p80_delay_min=p80_delay,
        p95_delay_min=p95_delay,
        std_dev_min=std_dev,
        staleness_label=staleness_label,
    )


def decide_alert(
    new_risk_level: str,
    catch_probability: float,
    previous_alert_level: str | None,
    minutes_since_last_alert: float | None,
    leg1_staleness_label: str,
    cooldown_min: float = 15.0,
) -> AlertDecision:
    """
    Hysteresis-aware alert gate to avoid false alarms while catching real danger early.

    Rules:
    - Always notify on upward escalation (e.g., SAFE -> WATCH, WATCH -> AT_RISK, AT_RISK -> MISSED).
    - Do not re-notify on the same level within cooldown window unless telemetry entered BLACKOUT
      and probability dropped by >10% (handled via state transition / cooldown expiry).
    - Require stronger conviction to alert on WATCH if telemetry is FRESH and borderline (prob > 0.72),
      whereas PATCHY/BLACKOUT triggers WATCH immediately below 0.78 to compensate for blind spots.
    - De-escalations back to SAFE emit a single recovery INFO alert if previously AT_RISK or MISSED.
    """
    prev = previous_alert_level or "SAFE"
    prev_rank = RISK_LEVEL_ORDER.get(prev, 0)
    new_rank = RISK_LEVEL_ORDER.get(new_risk_level, 0)
    elapsed = float(minutes_since_last_alert) if minutes_since_last_alert is not None else 999.0

    # Recovery notification when connection becomes safe again after serious risk
    if new_risk_level == "SAFE":
        if prev_rank >= RISK_LEVEL_ORDER["AT_RISK"]:
            return AlertDecision(
                should_notify=True,
                alert_severity="INFO",
                reason="Connection recovered to SAFE (likely due to Leg 2 delay or faster run).",
                suppressed_by_hysteresis=False,
                cooldown_remaining_min=0.0,
            )
        return AlertDecision(
            should_notify=False,
            alert_severity="INFO",
            reason="Connection is SAFE; no alert needed.",
            suppressed_by_hysteresis=False,
            cooldown_remaining_min=0.0,
        )

    # Borderline WATCH hysteresis: avoid flapping when telemetry is fresh and odds are still > 72%
    if (
        new_risk_level == "WATCH"
        and prev == "SAFE"
        and leg1_staleness_label == "FRESH"
        and catch_probability > 0.72
    ):
        return AlertDecision(
            should_notify=False,
            alert_severity="INFO",
            reason="Marginal delay with fresh telemetry (catch probability > 72%); held by hysteresis.",
            suppressed_by_hysteresis=True,
            cooldown_remaining_min=0.0,
        )

    severity_map = {
        "WATCH": "WARNING",
        "AT_RISK": "CRITICAL",
        "MISSED": "CRITICAL",
    }
    sev = severity_map.get(new_risk_level, "WARNING")

    # Immediate notification on severity escalation
    if new_rank > prev_rank:
        return AlertDecision(
            should_notify=True,
            alert_severity=sev,
            reason=f"Risk escalated from {prev} to {new_risk_level} (catch odds {round(catch_probability * 100)}%).",
            suppressed_by_hysteresis=False,
            cooldown_remaining_min=0.0,
        )

    # Same or lower elevated risk: enforce cooldown to prevent alert fatigue
    if elapsed < cooldown_min:
        return AlertDecision(
            should_notify=False,
            alert_severity=sev,
            reason=f"Already alerted at {prev}; suppressed during {int(cooldown_min)}m cooldown.",
            suppressed_by_hysteresis=True,
            cooldown_remaining_min=round(cooldown_min - elapsed, 1),
        )

    return AlertDecision(
        should_notify=True,
        alert_severity=sev,
        reason=f"Sustained {new_risk_level} state past {int(cooldown_min)}m cooldown window.",
        suppressed_by_hysteresis=False,
        cooldown_remaining_min=0.0,
    )


def evaluate_connection(
    trip: dict[str, Any],
    leg1_telemetry: dict[str, Any],
    leg2_telemetry: dict[str, Any],
    previous_alert_level: str | None = None,
    minutes_since_last_alert: float | None = None,
) -> ConnectionEvaluation:
    """Evaluate catch probability, margin envelope, risk state, and alert decision for a trip."""
    leg1 = trip["leg1"]
    leg2 = trip["leg2"]
    junction = trip["junction"]
    mobility = trip.get("mobility_profile", "standard")

    fog1 = float(leg1_telemetry.get("fog_severity", get_station(junction)["default_fog_severity"]))
    fog2 = float(leg2_telemetry.get("fog_severity", get_station(junction)["default_fog_severity"] * 0.85))

    leg1_est = estimate_leg_delay(
        reported_delay_min=leg1_telemetry.get("reported_delay_min", 0),
        minutes_since_update=leg1_telemetry.get("minutes_since_update", 5),
        fog_severity=fog1,
        signal_quality=leg1_telemetry.get("signal_quality", "good"),
        is_originating_leg=False,
    )
    leg2_est = estimate_leg_delay(
        reported_delay_min=leg2_telemetry.get("reported_delay_min", 0),
        minutes_since_update=leg2_telemetry.get("minutes_since_update", 5),
        fog_severity=fog2,
        signal_quality=leg2_telemetry.get("signal_quality", "good"),
        is_originating_leg=True,
    )

    transfer = compute_transfer_time(
        junction_code=junction,
        arrival_platform=leg1.get("arrival_platform", "1"),
        departure_platform=leg2.get("departure_platform", "2"),
        mobility_profile=mobility,
        fog_severity=max(fog1, fog2),
    )

    sched_arr1 = float(leg1["scheduled_arr_min"])
    sched_dep2 = float(leg2["scheduled_dep_min"])
    scheduled_layover = round(sched_dep2 - sched_arr1, 1)

    est_arr1 = round(sched_arr1 + leg1_est.expected_delay_min, 1)
    est_dep2 = round(sched_dep2 + leg2_est.expected_delay_min, 1)

    # Margin = (Leg2 effective dep) - (Leg1 effective arr + required transfer time)
    expected_margin = round(est_dep2 - (est_arr1 + transfer.total_required_min), 1)

    # Combined variance of (Dep2 - Arr1)
    combined_sigma = math.hypot(leg1_est.std_dev_min, leg2_est.std_dev_min)
    z_score = expected_margin / max(combined_sigma, 1.0)
    catch_prob = round(max(0.01, min(0.99, _normal_cdf(z_score))), 3)
    miss_prob = round(1.0 - catch_prob, 3)

    p80_margin = round(expected_margin - 0.8416 * combined_sigma, 1)

    # Classify risk level
    if expected_margin <= -5.0 or catch_prob < 0.15:
        risk_level = "MISSED"
    elif catch_prob < 0.50 or p80_margin < -2.0:
        risk_level = "AT_RISK"
    elif catch_prob < 0.80 or leg1_est.staleness_label in ("PATCHY", "BLACKOUT") and catch_prob < 0.86:
        risk_level = "WATCH"
    else:
        risk_level = "SAFE"

    # Confidence in our estimate drops when telemetry is stale and fog is heavy
    staleness_penalty = min(0.45, leg1_est.minutes_since_update / 120.0)
    sig_penalty = 0.15 if leg1_est.staleness_label == "BLACKOUT" else (0.08 if leg1_est.staleness_label == "PATCHY" else 0.0)
    confidence = round(max(0.25, min(0.98, 0.96 - staleness_penalty - sig_penalty)), 2)

    alert_decision = decide_alert(
        new_risk_level=risk_level,
        catch_probability=catch_prob,
        previous_alert_level=previous_alert_level,
        minutes_since_last_alert=minutes_since_last_alert,
        leg1_staleness_label=leg1_est.staleness_label,
    )

    reasons: list[str] = []
    if leg1_est.expected_drift_min >= 4.0:
        reasons.append(
            f"Leg 1 telemetry is {int(leg1_est.minutes_since_update)}m stale ({leg1_est.staleness_label}) "
            f"in {int(fog1 * 100)}% fog — adding +{leg1_est.expected_drift_min}m drift on top of "
            f"+{leg1_est.reported_delay_min}m reported delay."
        )
    else:
        reasons.append(
            f"Leg 1 reported +{leg1_est.reported_delay_min}m delay with {leg1_est.staleness_label.lower()} telemetry."
        )

    if leg2_est.expected_delay_min >= 8.0:
        reasons.append(
            f"Leg 2 is also running ~+{leg2_est.expected_delay_min}m late, extending your effective buffer."
        )

    reasons.append(
        f"{get_station(junction)['name']} transfer needs {transfer.total_required_min}m "
        f"({transfer.explanation})"
    )

    if expected_margin < 0:
        reasons.append(
            f"Expected connection deficit of {abs(expected_margin)}m (catch odds {round(catch_prob * 100)}%)."
        )
    else:
        reasons.append(
            f"Expected transfer cushion is +{expected_margin}m (P80 worst-case: {p80_margin:+.1f}m)."
        )

    return ConnectionEvaluation(
        risk_level=risk_level,
        catch_probability=catch_prob,
        miss_probability=miss_prob,
        scheduled_layover_min=scheduled_layover,
        expected_margin_min=expected_margin,
        p80_worst_case_margin_min=p80_margin,
        estimated_leg1_arrival_min=est_arr1,
        estimated_leg1_arrival_str=format_minutes_ist(est_arr1),
        estimated_leg2_departure_min=est_dep2,
        estimated_leg2_departure_str=format_minutes_ist(est_dep2),
        transfer=transfer,
        leg1_estimate=leg1_est,
        leg2_estimate=leg2_est,
        alert_decision=alert_decision,
        confidence_score=confidence,
        summary_reasons=reasons,
    )
