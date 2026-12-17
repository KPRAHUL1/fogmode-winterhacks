# FogMode — Under-3-Minute YouTube Demo Script

**Target Duration:** ~2 minutes 35 seconds (strictly under 3:00).  
**Before Recording:**
- Start backend (`python backend/local_server.py`) and frontend (`cd frontend && npm run dev`).
- Open `http://localhost:5173` in a clean browser window.
- Have `template.yaml` or AWS Console / SAM CLI output ready in a second tab.

---

### [0:00 – 0:25] The Winter Problem & Who It's For
- **Show:** FogMode dashboard loaded with **Dense Fog Blackout at Kanpur (12302 → 12310)**.
- **Say:** *"Hi, I'm Rahul from team TamilLoft. Every winter across North India, fog delays multi-leg train journeys—and worse, live train tracking often freezes for 30 to 50 minutes in dense fog corridors. A commuter taking Howrah Rajdhani to Kanpur and catching Tejas Rajdhani to Patna needs to know early if their connection is actually broken, not after they miss the train."*

### [0:25 – 1:10] Live Demo: The Hard Part (Patchy Telemetry + Platform Transfer)
- **Action:** Point to the **Corridor Fog Map**, **Catch Probability KPI**, and **Transfer Breakdown**.
- **Say:** *"Standard apps only look at the last reported delay. FogMode models two hard realities: first, telemetry staleness—a 46-minute blackout in 88% fog adds expected drift and widens arrival uncertainty. Second, variable platform transfers—moving from Platform 2 to Platform 6 across Kanpur's foot-overbridge with heavy luggage needs 29+ minutes, not a generic 10-minute guess."*
- **Action:** Click **Clear Morning** → show `SAFE`, then click **Inject 45m Fog Blackout** → show `AT_RISK`/`MISSED` escalation, **Strands Briefing**, and **Next Viable Connections** (`12424`, `12368`, `12394`) ranked by post-transfer buffer.

### [1:10 – 1:50] Hysteresis, Live Fog Weather & New Trip
- **Action:** Click **Force Alert Check** / adjust slider slightly and point to **Latest Alert Gate Decision** (`HELD BY HYSTERESIS` vs `SNS DISPATCHED`).
- **Action:** Click **Sync Live Fog Weather** to pull real visibility/temperature for Kanpur Central via Open-Meteo.
- **Say:** *"To prevent alert spam during patchy updates, FogMode uses hysteresis and a 15-minute cooldown—holding borderline noise while escalating immediately when risk crosses thresholds. We also sync real junction visibility and let commuters subscribe via Amazon SNS."*

### [1:50 – 2:35] Where AWS Fits (Mandatory!)
- **Action:** Show the **AWS Serverless Pipeline Inspector** card in the UI, click **Run EventBridge Sweep**, then switch briefly to `template.yaml` and terminal (`sam build` / `pytest` / AWS Console if deployed).
- **Say:** *"Under the hood, FogMode is built with AWS SAM: Amazon EventBridge triggers a Lambda monitor every 5 minutes to evaluate active trips stored in DynamoDB, publishes deduplicated risk alerts to Amazon SNS, serves the React dashboard through API Gateway and Lambda, and uses AWS Strands Agents for commuter action briefings. Thanks for watching!"*
