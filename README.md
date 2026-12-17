# FogMode — Winter Train Connection Guardian

Built for **WINTERHACKS (WeMakeDevs × AWS Builder Center)**, Dec 17–20, 2026.

## Problem
During North and East Indian winter fog, multi-leg train commuters face compounding delays, patchy GPS/NTES telemetry blackouts, and unpredictable platform transfer times at major junctions (e.g., New Delhi, Kanpur Central, Prayagraj, Pt. Deen Dayal Upadhyaya Jn, Patna). Standard delay notifications tell you too late—or spam you on minor fluctuations.

## What FogMode Does
FogMode monitors multi-leg train journeys and decides **when** a connection is truly at risk—even when train updates go stale—then surfaces ranked fallback trains and actionable commuter briefings.

### The Hard Part: Patchy Telemetry + Variable Platform Transfer Times
1. **Staleness & Fog-Corridor Drift Modeling**: Widens arrival uncertainty (`P50` / `P80` / `P95`) when telemetry pings are stale inside dense winter fog corridors.
2. **Station-Aware Transfer Penalties**: Accounts for platform distance, foot-overbridge crossings, and passenger mobility/luggage profiles (`standard`, `heavy_luggage`, `elderly_assisted`).
3. **Hysteresis & Cooldown Alerting**: Prevents alert fatigue while escalating `SAFE → WATCH → AT_RISK → MISSED` notifications through Amazon SNS and DynamoDB deduplication.
4. **Automatic Fallback Rerouting & Strands Advisory**: Recommends the next viable connecting trains from the transfer junction and generates clear plain-language guidance using AWS Strands Agents.

## AWS Architecture
- **AWS SAM (`template.yaml`)**: Infrastructure-as-Code for serverless deployment and local testing.
- **Amazon EventBridge**: Scheduled rule (`rate(5 minutes)`) triggering `FogMonitorFunction` to evaluate active multi-leg trips.
- **AWS Lambda**:
  - `ApiFunction`: REST API (`API Gateway`) for trip management, telemetry simulation, and reroute queries.
  - `FogMonitorFunction`: Scheduled risk evaluation, alert hysteresis checks, and SNS dispatch.
- **Amazon DynamoDB**: Stores active trips (`FogModeTrips`), telemetry snapshots (`FogModeTelemetry`), and deduplicated alerts (`FogModeAlerts`).
- **Amazon SNS**: Dispatches connection risk & reroute notifications (`FogModeAlertsTopic`).
- **AWS Strands Agents**: Formats telemetry, survival probability, and next-service alternatives into concise commuter action briefs.

## Repository Structure
```text
├── template.yaml              # AWS SAM infrastructure template
├── backend/
│   ├── src/
│   │   ├── engine/            # Risk engine, fog drift model, reroute finder, Strands advisory
│   │   ├── data/              # Indian winter fog corridors, stations & train schedules
│   │   ├── storage/           # DynamoDB + local in-memory/SQLite-backed dev repository
│   │   └── handlers/          # Lambda handlers (API Gateway & EventBridge + SNS)
│   ├── tests/                 # Pytest suite for risk math, hysteresis, rerouting & handlers
│   └── local_server.py        # Fast local dev server mirroring API Gateway + EventBridge ticks
└── frontend/                  # React + TypeScript interactive commuter & simulator dashboard
```


## Quick Start (Local)

1. **Start the backend API (runs the AWS Lambda handler locally):**
   ```powershell
   python backend/local_server.py
   ```
2. **Start the frontend dashboard:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.
3. **Run backend tests:**
   ```powershell
   python -m pytest backend/tests -v
   ```

## Deploy to AWS (Free Tier / Credits)
```powershell
sam build --template template.yaml
sam deploy --guided
```
This provisions `FogModeHttpApi` (API Gateway), `FogModeApiFunction` and `FogMonitorFunction` (Lambda + EventBridge 5-minute schedule), three DynamoDB tables (`FogModeTripsTable`, `FogModeTelemetryTable`, `FogModeAlertsTable`), and `FogModeAlertsTopic` (SNS).
