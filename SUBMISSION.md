# WINTERHACKS Submission Writeup — FogMode

## Project Title
**FogMode — Winter Train Connection Guardian**

## The Problem
Every December–January across North and East India, dense winter fog causes cascading train delays and frequent GPS/NTES telemetry blackouts. Commuters taking a two-leg train journey (e.g., New Delhi → Kanpur Central → Patna) face a painful dilemma:
- Standard delay alerts fire too late or spam commuters on minor fluctuations.
- During a 30–60 minute telemetry blackout inside a fog belt, the train keeps losing time even though its reported delay looks frozen.
- A "35-minute layover" at a major junction can actually be impossible when arriving on Platform 2 and departing on Platform 6 across a crowded foot-overbridge with heavy luggage or elderly passengers.

## What We Built
FogMode monitors multi-leg winter train connections and evaluates **when** a connection is truly at risk, then dispatches deduplicated alerts and surfaces ranked fallback trains from the transfer junction.

### The Hard Part (Engineering Highlights)
1. **Staleness & Fog-Corridor Drift Estimation (`backend/src/engine/risk_engine.py`)**:
   - Models telemetry age (`FRESH`, `PATCHY`, `BLACKOUT`) alongside corridor fog severity (synced live via Open-Meteo visibility data or simulated in real time).
   - Applies asymmetric positive delay drift and widens arrival uncertainty (`P80`, `P95`, `std_dev`) when GPS updates go silent in dense fog.
2. **Variable Station Platform Transfer Modeling**:
   - Calculates realistic transfer time (`base_walk_min` + cross-concourse `fob_crossing_min` + `mobility_extra_min` for `standard` / `heavy_luggage` / `elderly_assisted` + winter fog crowding buffer).
3. **Hysteresis & Cooldown Alert Gating**:
   - Evaluates closed-form connection catch probability and prevents alert fatigue by suppressing marginal fresh-telemetry `WATCH` flapping and enforcing a 15-minute cooldown while immediately escalating on `WATCH → AT_RISK → MISSED` transitions.
4. **Ranked Fallback Rerouting & AWS Strands Commuter Briefing**:
   - Computes next viable connecting trains from the junction that clear the passenger's real transfer time (`reroute_finder.py`) and generates concise, actionable commuter guidance via **AWS Strands Agents** (`advisory_agent.py`).

## Where AWS Fits
- **AWS SAM (`template.yaml`)**: Infrastructure-as-Code defining the serverless API, scheduled worker, DynamoDB tables, and SNS topic.
- **Amazon EventBridge**: Scheduled rule (`rate(5 minutes)`) invoking `FogMonitorFunction` to sweep active multi-leg trips.
- **AWS Lambda**: `FogModeApiFunction` (REST API) and `FogMonitorFunction` (risk evaluator & alert dispatcher).
- **Amazon DynamoDB**: Stores active trips (`FogModeTripsTable`), train telemetry (`FogModeTelemetryTable`), and deduplicated alerts (`FogModeAlertsTable`).
- **Amazon SNS**: Publishes escalating connection alerts (`FogModeAlertsTopic`) with email subscription support.
- **AWS Strands Agents (`strands-agents`)**: Agent tool (`summarize_station_transfer`) & commuter briefing orchestration with deterministic fallback.

## AI Coding Tools Used
- **Antigravity (Google DeepMind)** — used for architecture design, backend Python/SAM implementation, React + TypeScript dashboard scaffolding, and automated test verification.
