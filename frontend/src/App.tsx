import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CloudFog,
  CloudSun,
  Database,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrainFront,
} from 'lucide-react';
import {
  createTrip,
  fetchAlerts,
  fetchAwsInspector,
  fetchNetwork,
  fetchTrips,
  loadScenario,
  simulateTrip,
  subscribeSnsEmail,
  syncLiveWeather,
  triggerMonitorSweep,
} from './api';
import { CorridorMap } from './components/CorridorMap';
import type {
  AlertRecord,
  AwsInspectorSnapshot,
  DemoScenario,
  MobilityProfile,
  RiskLevel,
  StationInfo,
  TrainServiceInfo,
  TripRecord,
  WeatherInfo,
} from './types';

function formatClock(totalMin: number): string {
  const rounded = Math.round(totalMin);
  const dayOffset = Math.floor(rounded / 1440);
  const clock = ((rounded % 1440) + 1440) % 1440;
  const hh = String(Math.floor(clock / 60)).padStart(2, '0');
  const mm = String(clock % 60).padStart(2, '0');
  return `${hh}:${mm}${dayOffset > 0 ? ` (+${dayOffset}d)` : ''}`;
}

function riskColor(risk: RiskLevel): string {
  switch (risk) {
    case 'SAFE':
      return '#10b981';
    case 'WATCH':
      return '#f59e0b';
    case 'AT_RISK':
      return '#fb923c';
    case 'MISSED':
      return '#f43f5e';
  }
}

export default function App() {
  const [stations, setStations] = useState<StationInfo[]>([]);
  const [trains, setTrains] = useState<TrainServiceInfo[]>([]);
  const [scenarios, setScenarios] = useState<DemoScenario[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [inspector, setInspector] = useState<AwsInspectorSnapshot | null>(null);
  const [liveWeather, setLiveWeather] = useState<WeatherInfo | null>(null);
  const [subEmail, setSubEmail] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [sweepBanner, setSweepBanner] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);

  // Simulator controls bound to selected trip
  const [leg1Delay, setLeg1Delay] = useState<number>(24);
  const [leg1Stale, setLeg1Stale] = useState<number>(46);
  const [fogSeverity, setFogSeverity] = useState<number>(0.88);
  const [leg1Signal, setLeg1Signal] = useState<string>('patchy');
  const [leg2Delay, setLeg2Delay] = useState<number>(6);
  const [arrPlatform, setArrPlatform] = useState<string>('2');
  const [depPlatform, setDepPlatform] = useState<string>('6');
  const [mobility, setMobility] = useState<MobilityProfile>('heavy_luggage');

  // New Trip modal fields
  const [newPassenger, setNewPassenger] = useState<string>('Rahul K');
  const [newLeg1Train, setNewLeg1Train] = useState<string>('12302');
  const [newLeg2Train, setNewLeg2Train] = useState<string>('12310');
  const [newMobility, setNewMobility] = useState<MobilityProfile>('standard');

  const selectedTrip = useMemo(
    () => trips.find((t) => t.trip_id === selectedTripId) || trips[0] || null,
    [trips, selectedTripId],
  );

  const syncControlsFromTrip = useCallback((trip: TripRecord | null) => {
    if (!trip) return;
    const t1 = trip.latest_telemetry?.leg1;
    const t2 = trip.latest_telemetry?.leg2;
    if (t1) {
      setLeg1Delay(Math.round(t1.reported_delay_min));
      setLeg1Stale(Math.round(t1.minutes_since_update));
      setFogSeverity(Number(t1.fog_severity));
      setLeg1Signal(t1.signal_quality || 'good');
    }
    if (t2) {
      setLeg2Delay(Math.round(t2.reported_delay_min));
    }
    setArrPlatform(trip.leg1.arrival_platform);
    setDepPlatform(trip.leg2.departure_platform);
    setMobility(trip.mobility_profile);
  }, []);

  const refreshAll = useCallback(
    async (preferTripId?: string) => {
      try {
        const [net, tripRes, alertRes, inspRes] = await Promise.all([
          fetchNetwork(),
          fetchTrips(),
          fetchAlerts(),
          fetchAwsInspector(),
        ]);
        setStations(net.stations);
        setTrains(net.trains);
        setScenarios(net.scenarios);
        setTrips(tripRes.trips);
        setAlerts(alertRes.alerts);
        setInspector(inspRes);

        const targetId = preferTripId || selectedTripId || tripRes.trips[0]?.trip_id || '';
        setSelectedTripId(targetId);
        const target = tripRes.trips.find((t) => t.trip_id === targetId) || tripRes.trips[0] || null;
        syncControlsFromTrip(target);
        setErrorMsg('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to reach FogMode backend');
      }
    },
    [selectedTripId, syncControlsFromTrip],
  );

  useEffect(() => {
    void refreshAll();
  }, []); // initial load

  const handleLoadScenario = async (scenarioId: string) => {
    setBusy(true);
    try {
      const res = await loadScenario(scenarioId);
      await refreshAll(res.trip.trip_id);
      syncControlsFromTrip(res.trip);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load scenario');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async (overrides?: {
    delay1?: number;
    stale1?: number;
    fog?: number;
    sig?: string;
    delay2?: number;
    resetCooldown?: boolean;
  }) => {
    if (!selectedTrip) return;
    setBusy(true);
    const d1 = overrides?.delay1 ?? leg1Delay;
    const s1 = overrides?.stale1 ?? leg1Stale;
    const fg = overrides?.fog ?? fogSeverity;
    const sg = overrides?.sig ?? leg1Signal;
    const d2 = overrides?.delay2 ?? leg2Delay;
    if (overrides?.delay1 !== undefined) setLeg1Delay(d1);
    if (overrides?.stale1 !== undefined) setLeg1Stale(s1);
    if (overrides?.fog !== undefined) setFogSeverity(fg);
    if (overrides?.sig !== undefined) setLeg1Signal(sg);
    if (overrides?.delay2 !== undefined) setLeg2Delay(d2);

    try {
      const res = await simulateTrip(selectedTrip.trip_id, {
        leg1_telemetry: {
          reported_delay_min: d1,
          minutes_since_update: s1,
          fog_severity: fg,
          signal_quality: sg,
          last_station: selectedTrip.latest_telemetry?.leg1?.last_station || 'En route',
        },
        leg2_telemetry: {
          reported_delay_min: d2,
          minutes_since_update: 5,
          fog_severity: Math.max(0.2, fg * 0.8),
          signal_quality: 'good',
          last_station: selectedTrip.junction,
        },
        arrival_platform: arrPlatform,
        departure_platform: depPlatform,
        mobility_profile: mobility,
        reset_cooldown: Boolean(overrides?.resetCooldown),
      });
      setTrips((prev) => prev.map((t) => (t.trip_id === res.trip.trip_id ? res.trip : t)));
      const [alertRes, inspRes] = await Promise.all([fetchAlerts(), fetchAwsInspector()]);
      setAlerts(alertRes.alerts);
      setInspector(inspRes);
      setSweepBanner(
        res.sns_dispatched
          ? `SNS Alert Published: ${res.trip.latest_evaluation.risk_level}`
          : `Evaluated (${res.trip.latest_evaluation.alert_decision.reason})`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEventBridgeSweep = async () => {
    setBusy(true);
    try {
      const res = await triggerMonitorSweep();
      setSweepBanner(
        `EventBridge Sweep: evaluated ${res.trips_evaluated} trip(s), dispatched ${res.alerts_sent} SNS alert(s).`,
      );
      await refreshAll(selectedTrip?.trip_id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sweep failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncLiveWeather = async () => {
    if (!selectedTrip) return;
    setBusy(true);
    try {
      const res = await syncLiveWeather(selectedTrip.trip_id);
      setLiveWeather(res.weather);
      setFogSeverity(res.weather.fog_severity);
      setSweepBanner(
        `Weather Sync (${res.weather.source}): ${res.weather.station_name} is ${res.weather.temperature_c}°C, visibility ${res.weather.visibility_m}m (${res.weather.condition_label}).`,
      );
      await refreshAll(res.trip.trip_id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Weather sync failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSubscribeEmail = async () => {
    if (!subEmail.trim()) return;
    setBusy(true);
    try {
      const res = await subscribeSnsEmail(subEmail.trim());
      setSubEmail('');
      setSweepBanner(`SNS Subscription (${res.subscription.status}): ${res.subscription.email}`);
      const inspRes = await fetchAwsInspector();
      setInspector(inspRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SNS subscription failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTrip = async () => {
    const leg1Svc = trains.find((t) => t.train_number === newLeg1Train);
    const leg2Svc = trains.find((t) => t.train_number === newLeg2Train);
    if (!leg1Svc || !leg2Svc) return;
    setBusy(true);
    try {
      const res = await createTrip({
        passenger_name: newPassenger || 'Commuter',
        origin: leg1Svc.origin,
        junction: leg1Svc.destination,
        destination: leg2Svc.destination,
        mobility_profile: newMobility,
        leg1: {
          train_number: leg1Svc.train_number,
          train_name: leg1Svc.train_name,
          scheduled_dep_min: leg1Svc.scheduled_dep_min,
          scheduled_arr_min: leg1Svc.scheduled_arr_min,
          arrival_platform: leg1Svc.default_platform,
        },
        leg2: {
          train_number: leg2Svc.train_number,
          train_name: leg2Svc.train_name,
          scheduled_dep_min: leg2Svc.scheduled_dep_min,
          scheduled_arr_min: leg2Svc.scheduled_arr_min,
          departure_platform: leg2Svc.default_platform,
        },
        leg1_telemetry: {
          reported_delay_min: 18,
          minutes_since_update: 22,
          fog_severity: 0.78,
          signal_quality: 'patchy',
          last_station: `${leg1Svc.origin} Corridor`,
        },
        leg2_telemetry: {
          reported_delay_min: 4,
          minutes_since_update: 5,
          fog_severity: 0.65,
          signal_quality: 'good',
          last_station: leg1Svc.destination,
        },
      });
      setShowCreateModal(false);
      await refreshAll(res.trip.trip_id);
      syncControlsFromTrip(res.trip);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create trip');
    } finally {
      setBusy(false);
    }
  };

  const compatibleLeg2Trains = useMemo(() => {
    const leg1Svc = trains.find((t) => t.train_number === newLeg1Train);
    if (!leg1Svc) return [];
    return trains.filter((t) => t.origin === leg1Svc.destination);
  }, [trains, newLeg1Train]);

  useEffect(() => {
    if (compatibleLeg2Trains.length > 0 && !compatibleLeg2Trains.some((t) => t.train_number === newLeg2Train)) {
      setNewLeg2Train(compatibleLeg2Trains[0].train_number);
    }
  }, [compatibleLeg2Trains, newLeg2Train]);

  const evalData = selectedTrip?.latest_evaluation;
  const briefing = selectedTrip?.latest_briefing;
  const fallbacks = selectedTrip?.latest_fallbacks || [];
  const stationMap = useMemo(() => Object.fromEntries(stations.map((s) => [s.code, s])), [stations]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-wrap">
          <div className="brand-logo">
            <CloudFog size={22} />
          </div>
          <div>
            <h1 className="brand-title">FogMode</h1>
            <p className="brand-sub">
              Winter Fog Multi-Leg Train Connection Guardian · Patchy Telemetry &amp; Platform Risk Engine
            </p>
          </div>
        </div>

        <div className="topbar-actions">
          <div className="aws-pill-row">
            <span className="aws-pill">EventBridge (5m)</span>
            <span className="aws-pill">AWS Lambda</span>
            <span className="aws-pill">DynamoDB</span>
            <span className="aws-pill">Amazon SNS</span>
            <span className="aws-pill">Strands Agents</span>
          </div>
          <button className="btn btn-amber" onClick={handleEventBridgeSweep} disabled={busy}>
            <RefreshCw size={15} />
            Run EventBridge Sweep
          </button>
          <button className="btn" onClick={handleSyncLiveWeather} disabled={busy || !selectedTrip}>
            <CloudSun size={15} />
            Sync Live Fog Weather
          </button>
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <Plus size={15} />
            New Trip
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="card" style={{ borderColor: '#f43f5e', marginBottom: 14, color: '#fda4af' }}>
          <strong>Connection Error:</strong> {errorMsg}
        </div>
      )}

      {sweepBanner && (
        <div
          className="card"
          style={{
            padding: '10px 14px',
            marginBottom: 14,
            borderColor: 'rgba(56, 189, 248, 0.45)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '0.84rem', color: '#bae6fd' }}>{sweepBanner}</span>
          <button className="btn" style={{ padding: '4px 9px', fontSize: '0.75rem' }} onClick={() => setSweepBanner('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* Curated Demo Scenarios */}
      <section className="scenario-strip">
        {scenarios.map((sc) => {
          const isActive = selectedTrip?.trip_id === `demo-${sc.scenario_id}`;
          return (
            <button
              key={sc.scenario_id}
              className={`scenario-card ${isActive ? 'active' : ''}`}
              onClick={() => handleLoadScenario(sc.scenario_id)}
              disabled={busy}
            >
              <div className="scenario-title">{sc.title}</div>
              <div className="scenario-sub">{sc.subtitle}</div>
            </button>
          );
        })}
      </section>

      {/* Active Trips Tabs if user created custom trips */}
      {trips.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {trips.map((t) => (
            <button
              key={t.trip_id}
              className={`btn ${selectedTrip?.trip_id === t.trip_id ? 'btn-primary' : ''}`}
              onClick={() => {
                setSelectedTripId(t.trip_id);
                syncControlsFromTrip(t);
              }}
            >
              <TrainFront size={14} />
              {t.origin}→{t.junction}→{t.destination} ({t.latest_evaluation.risk_level})
            </button>
          ))}
        </div>
      )}

      {selectedTrip && evalData && (
        <div className="main-grid">
          {/* LEFT COLUMN: Risk Evaluation, Transfer Timeline, Strands Briefing, Fallbacks */}
          <div className="stack-col">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">
                    <TrainFront size={18} color="#38bdf8" />
                    {selectedTrip.origin} → {selectedTrip.junction} → {selectedTrip.destination}
                  </h2>
                  <div className="muted-xs" style={{ marginTop: 4 }}>
                    Passenger: <strong>{selectedTrip.passenger_name}</strong> · Transfer at{' '}
                    <strong>{stationMap[selectedTrip.junction]?.name || selectedTrip.junction}</strong> ·{' '}
                    Profile: <strong>{selectedTrip.mobility_profile.replace('_', ' ')}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className={`badge staleness-${evalData.leg1_estimate.staleness_label}`}>
                    <Radio size={12} />
                    {evalData.leg1_estimate.staleness_label} ({Math.round(evalData.leg1_estimate.minutes_since_update)}m)
                  </span>
                  <span className={`badge risk-${evalData.risk_level}`}>{evalData.risk_level}</span>
                </div>
              </div>

              <CorridorMap
                origin={selectedTrip.origin}
                junction={selectedTrip.junction}
                destination={selectedTrip.destination}
                leg1Train={selectedTrip.leg1.train_number}
                leg2Train={selectedTrip.leg2.train_number}
                fogSeverity={evalData.leg1_estimate.fog_severity}
                stalenessLabel={evalData.leg1_estimate.staleness_label}
                riskLevel={evalData.risk_level}
                topFallback={fallbacks[0] || null}
              />

              {liveWeather && liveWeather.station_code === selectedTrip.junction && (
                <div
                  className="muted-xs"
                  style={{
                    marginBottom: 12,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                  }}
                >
                  Live Junction Weather ({liveWeather.source}): <strong>{liveWeather.station_name}</strong> ·{' '}
                  {liveWeather.temperature_c}°C · Visibility {liveWeather.visibility_m}m ·{' '}
                  <strong>{liveWeather.condition_label}</strong>
                </div>
              )}

              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-label">Catch Probability</div>
                  <div className="kpi-value" style={{ color: riskColor(evalData.risk_level) }}>
                    {Math.round(evalData.catch_probability * 100)}%
                  </div>
                  <div className="kpi-sub">Confidence: {Math.round(evalData.confidence_score * 100)}%</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Expected Margin</div>
                  <div className="kpi-value">
                    {evalData.expected_margin_min >= 0 ? '+' : ''}
                    {evalData.expected_margin_min}m
                  </div>
                  <div className="kpi-sub">P80 worst: {evalData.p80_worst_case_margin_min}m</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Leg 1 Effective Delay</div>
                  <div className="kpi-value">+{evalData.leg1_estimate.expected_delay_min}m</div>
                  <div className="kpi-sub">
                    Rep +{evalData.leg1_estimate.reported_delay_min}m + Drift +{evalData.leg1_estimate.expected_drift_min}m
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Platform Transfer</div>
                  <div className="kpi-value">{evalData.transfer.total_required_min}m</div>
                  <div className="kpi-sub">
                    PF {selectedTrip.leg1.arrival_platform} → PF {selectedTrip.leg2.departure_platform}
                  </div>
                </div>
              </div>

              <div className="prob-bar-track" title="Estimated connection catch probability">
                <div
                  className="prob-bar-fill"
                  style={{
                    width: `${Math.round(evalData.catch_probability * 100)}%`,
                    backgroundColor: riskColor(evalData.risk_level),
                  }}
                />
              </div>

              <div className="timeline-box">
                <div className="timeline-row">
                  <div className="leg-pill">
                    <div className="leg-tag">Leg 1 Arrival</div>
                    <div className="leg-name">
                      {selectedTrip.leg1.train_number} · {selectedTrip.leg1.train_name}
                    </div>
                    <div className="leg-meta">
                      Sched {formatClock(selectedTrip.leg1.scheduled_arr_min)} → Est{' '}
                      <strong>{evalData.estimated_leg1_arrival_str}</strong> (PF {selectedTrip.leg1.arrival_platform})
                    </div>
                  </div>

                  <ArrowRight size={18} color="#64748b" />

                  <div className="transfer-center">
                    <div style={{ fontSize: '0.72rem', color: '#93c5fd', fontWeight: 700 }}>
                      TRANSFER ({evalData.transfer.total_required_min}m)
                    </div>
                    <div className="muted-xs" style={{ marginTop: 3 }}>
                      Walk {evalData.transfer.base_walk_min}m · FOB {evalData.transfer.fob_crossing_min}m
                    </div>
                    <div className="muted-xs">
                      Mob +{evalData.transfer.mobility_extra_min}m · Fog +{evalData.transfer.fog_congestion_buffer_min}m
                    </div>
                  </div>

                  <ArrowRight size={18} color="#64748b" />

                  <div className="leg-pill">
                    <div className="leg-tag">Leg 2 Departure</div>
                    <div className="leg-name">
                      {selectedTrip.leg2.train_number} · {selectedTrip.leg2.train_name}
                    </div>
                    <div className="leg-meta">
                      Sched {formatClock(selectedTrip.leg2.scheduled_dep_min)} → Est{' '}
                      <strong>{evalData.estimated_leg2_departure_str}</strong> (PF {selectedTrip.leg2.departure_platform})
                    </div>
                  </div>
                </div>
              </div>

              <ul className="reason-list">
                {evalData.summary_reasons.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </section>

            {/* Strands Agent Briefing */}
            {briefing && (
              <section className="briefing-box">
                <div className="card-header" style={{ marginBottom: 8 }}>
                  <h3 className="card-title">
                    <Sparkles size={17} color="#38bdf8" />
                    AWS Strands Commuter Briefing
                  </h3>
                  <span className="aws-pill">{briefing.engine}</span>
                </div>
                <p className="briefing-headline">{briefing.headline}</p>
                <p className="briefing-body">{briefing.recommended_action}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {briefing.checklist.map((item, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: '0.75rem',
                        background: 'rgba(15, 23, 42, 0.7)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        padding: '4px 10px',
                        borderRadius: 8,
                        color: '#cbd5e1',
                      }}
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Ranked Fallback Services */}
            <section className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <ShieldCheck size={17} color="#10b981" />
                  Next Viable Connections from {selectedTrip.junction} → {selectedTrip.destination}
                </h3>
                <span className="muted-xs">Ranked by buffer + winter reliability</span>
              </div>

              {fallbacks.length === 0 ? (
                <div className="muted-xs">
                  No same-corridor fallback services remaining within window for this arrival estimate.
                </div>
              ) : (
                <div className="fallback-list">
                  {fallbacks.map((fb) => (
                    <div key={fb.train_number} className="fallback-item">
                      <div className="fallback-left">
                        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {fb.train_number} · {fb.train_name}{' '}
                          <span className="muted-xs">({fb.train_class})</span>
                        </div>
                        <div className="muted-xs">
                          Departs <strong>{fb.departure_str}</strong> (PF {fb.departure_platform}) · Arrives{' '}
                          {fb.arrival_str} · {fb.seat_hint}
                        </div>
                      </div>
                      <div className="fallback-right">
                        <span
                          className={`badge ${
                            fb.buffer_after_transfer_min >= 18
                              ? 'risk-SAFE'
                              : fb.buffer_after_transfer_min >= 5
                                ? 'risk-WATCH'
                                : 'risk-AT_RISK'
                          }`}
                        >
                          {fb.confidence_tag} ({fb.buffer_after_transfer_min >= 0 ? '+' : ''}
                          {fb.buffer_after_transfer_min}m)
                        </span>
                        <span className="muted-xs">
                          Fog reliability: {Math.round(fb.fog_reliability * 100)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: Live Patchy Telemetry Simulator & SNS/Hysteresis Audit */}
          <div className="stack-col">
            <section className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Activity size={17} color="#f59e0b" />
                  Fog &amp; Patchy Telemetry Simulator
                </h3>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                <button
                  className="btn"
                  style={{ fontSize: '0.76rem', padding: '6px 10px' }}
                  onClick={() =>
                    handleSimulate({
                      delay1: 12,
                      stale1: 5,
                      fog: 0.35,
                      sig: 'good',
                      delay2: 4,
                      resetCooldown: true,
                    })
                  }
                  disabled={busy}
                >
                  Clear Morning
                </button>
                <button
                  className="btn btn-amber"
                  style={{ fontSize: '0.76rem', padding: '6px 10px' }}
                  onClick={() =>
                    handleSimulate({
                      delay1: 28,
                      stale1: 45,
                      fog: 0.9,
                      sig: 'patchy',
                      delay2: 4,
                      resetCooldown: true,
                    })
                  }
                  disabled={busy}
                >
                  Inject 45m Fog Blackout
                </button>
                <button
                  className="btn"
                  style={{ fontSize: '0.76rem', padding: '6px 10px', borderColor: '#f43f5e', color: '#fda4af' }}
                  onClick={() =>
                    handleSimulate({
                      delay1: 58,
                      stale1: 52,
                      fog: 0.95,
                      sig: 'lost',
                      delay2: 2,
                      resetCooldown: true,
                    })
                  }
                  disabled={busy}
                >
                  Severe Delay (Missed)
                </button>
              </div>

              <div className="control-group">
                <div className="control-label">
                  <span>Leg 1 Reported Delay</span>
                  <span>+{leg1Delay} min</span>
                </div>
                <input
                  id="sim-leg1-delay"
                  name="sim-leg1-delay"
                  type="range"
                  min={0}
                  max={120}
                  value={leg1Delay}
                  onChange={(e) => setLeg1Delay(Number(e.target.value))}
                />
              </div>

              <div className="control-group">
                <div className="control-label">
                  <span>Telemetry Staleness (Time Since Last Ping)</span>
                  <span>{leg1Stale} min</span>
                </div>
                <input
                  id="sim-leg1-stale"
                  name="sim-leg1-stale"
                  type="range"
                  min={0}
                  max={90}
                  value={leg1Stale}
                  onChange={(e) => setLeg1Stale(Number(e.target.value))}
                />
              </div>

              <div className="control-group">
                <div className="control-label">
                  <span>Corridor Fog Severity</span>
                  <span>{Math.round(fogSeverity * 100)}%</span>
                </div>
                <input
                  id="sim-fog-severity"
                  name="sim-fog-severity"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(fogSeverity * 100)}
                  onChange={(e) => setFogSeverity(Number(e.target.value) / 100)}
                />
              </div>

              <div className="control-group">
                <div className="control-label">
                  <span>Leg 2 Departure Delay (Extends Buffer)</span>
                  <span>+{leg2Delay} min</span>
                </div>
                <input
                  id="sim-leg2-delay"
                  name="sim-leg2-delay"
                  type="range"
                  min={0}
                  max={60}
                  value={leg2Delay}
                  onChange={(e) => setLeg2Delay(Number(e.target.value))}
                />
              </div>

              <div className="two-col" style={{ marginBottom: 12 }}>
                <div className="control-group" style={{ marginBottom: 0 }}>
                  <div className="control-label">
                    <span>Signal Quality</span>
                  </div>
                  <select
                    id="sim-signal-quality"
                    name="sim-signal-quality"
                    value={leg1Signal}
                    onChange={(e) => setLeg1Signal(e.target.value)}
                  >
                    <option value="good">Good (Live GPS)</option>
                    <option value="degraded">Degraded</option>
                    <option value="patchy">Patchy</option>
                    <option value="lost">Blackout / Lost</option>
                  </select>
                </div>

                <div className="control-group" style={{ marginBottom: 0 }}>
                  <div className="control-label">
                    <span>Mobility Profile</span>
                  </div>
                  <select
                    id="sim-mobility-profile"
                    name="sim-mobility-profile"
                    value={mobility}
                    onChange={(e) => setMobility(e.target.value as MobilityProfile)}
                  >
                    <option value="standard">Standard</option>
                    <option value="heavy_luggage">Heavy Luggage</option>
                    <option value="elderly_assisted">Elderly / Assisted</option>
                  </select>
                </div>
              </div>

              <div className="two-col" style={{ marginBottom: 14 }}>
                <div className="control-group" style={{ marginBottom: 0 }}>
                  <div className="control-label">
                    <span>Leg 1 Arrival PF</span>
                  </div>
                  <input
                    id="sim-arr-platform"
                    name="sim-arr-platform"
                    type="text"
                    value={arrPlatform}
                    onChange={(e) => setArrPlatform(e.target.value)}
                  />
                </div>
                <div className="control-group" style={{ marginBottom: 0 }}>
                  <div className="control-label">
                    <span>Leg 2 Departure PF</span>
                  </div>
                  <input
                    id="sim-dep-platform"
                    name="sim-dep-platform"
                    type="text"
                    value={depPlatform}
                    onChange={(e) => setDepPlatform(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => handleSimulate({ resetCooldown: false })}
                  disabled={busy}
                >
                  Apply &amp; Re-Evaluate
                </button>
                <button
                  className="btn"
                  onClick={() => handleSimulate({ resetCooldown: true })}
                  disabled={busy}
                  title="Clear alert cooldown and re-evaluate"
                >
                  Force Alert Check
                </button>
              </div>
            </section>

            {/* Hysteresis Gate & SNS Alert Feed */}
            <section className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <BellRing size={17} color="#38bdf8" />
                  Hysteresis Gate &amp; Amazon SNS Log
                </h3>
              </div>

              <div
                className="alert-item"
                style={{
                  marginBottom: 12,
                  borderColor: evalData.alert_decision.suppressed_by_hysteresis
                    ? 'rgba(245, 158, 11, 0.45)'
                    : 'rgba(56, 189, 248, 0.45)',
                }}
              >
                <div className="alert-top">
                  <strong style={{ fontSize: '0.82rem' }}>Latest Alert Gate Decision</strong>
                  <span className="badge risk-WATCH" style={{ fontSize: '0.68rem' }}>
                    {evalData.alert_decision.should_notify
                      ? 'SNS DISPATCHED'
                      : evalData.alert_decision.suppressed_by_hysteresis
                        ? 'HELD BY HYSTERESIS'
                        : 'NO ALERT NEEDED'}
                  </span>
                </div>
                <div className="muted-xs">{evalData.alert_decision.reason}</div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input
                  id="sns-subscribe-email"
                  name="sns-subscribe-email"
                  type="email"
                  placeholder="Subscribe email to SNS alerts..."
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                />
                <button className="btn" onClick={handleSubscribeEmail} disabled={busy || !subEmail.trim()}>
                  Subscribe
                </button>
              </div>

              <div className="alert-feed">
                {alerts.length === 0 ? (
                  <div className="muted-xs">No SNS alerts published yet.</div>
                ) : (
                  alerts.map((al) => (
                    <div key={al.alert_id} className="alert-item">
                      <div className="alert-top">
                        <span className={`badge risk-${al.risk_level}`} style={{ fontSize: '0.68rem' }}>
                          <AlertTriangle size={11} />
                          {al.risk_level} · {Math.round(al.catch_probability * 100)}%
                        </span>
                        <span className="muted-xs">
                          {new Date(al.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: 3 }}>{al.headline}</div>
                      <div className="muted-xs">{al.reason}</div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Live AWS Pipeline Inspector */}
            {inspector && (
              <section className="card">
                <div className="card-header">
                  <h3 className="card-title">
                    <Database size={17} color="#38bdf8" />
                    AWS Serverless Pipeline Inspector
                  </h3>
                  <span className="aws-pill">{inspector.storage_backend}</span>
                </div>
                <div className="two-col" style={{ marginBottom: 10 }}>
                  <div className="kpi-box">
                    <div className="kpi-label">DynamoDB Records</div>
                    <div className="muted-xs">
                      Trips: <strong>{inspector.tables.FogModeTrips}</strong> · Telemetry:{' '}
                      <strong>{inspector.tables.FogModeTelemetry}</strong> · Alerts:{' '}
                      <strong>{inspector.tables.FogModeAlerts}</strong>
                    </div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">EventBridge &amp; Strands</div>
                    <div className="muted-xs">
                      Rule: <strong>{inspector.eventbridge.schedule_expression}</strong> · Strands SDK:{' '}
                      <strong>{inspector.strands.sdk_installed ? 'Active' : 'Fallback'}</strong>
                    </div>
                  </div>
                </div>
                <div className="muted-xs">
                  SNS Topic: <code>{inspector.sns.topic_arn}</code> · Subscribers:{' '}
                  <strong>{inspector.sns.subscribers.length}</strong>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* New Trip Modal */}
      {showCreateModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="card-header">
              <h3 className="card-title">Monitor a New Multi-Leg Winter Trip</h3>
              <button className="btn" onClick={() => setShowCreateModal(false)}>
                Close
              </button>
            </div>

            <div className="control-group">
              <div className="control-label">
                <span>Passenger Name</span>
              </div>
              <input
                id="new-passenger-name"
                name="new-passenger-name"
                type="text"
                value={newPassenger}
                onChange={(e) => setNewPassenger(e.target.value)}
              />
            </div>

            <div className="control-group">
              <div className="control-label">
                <span>Leg 1 Train (Origin → Transfer Junction)</span>
              </div>
              <select
                id="new-leg1-train"
                name="new-leg1-train"
                value={newLeg1Train}
                onChange={(e) => setNewLeg1Train(e.target.value)}
              >
                {trains
                  .filter((t) => ['NDLS', 'ASR'].includes(t.origin))
                  .map((t) => (
                    <option key={t.train_number} value={t.train_number}>
                      {t.train_number} · {t.train_name} ({t.origin} → {t.destination})
                    </option>
                  ))}
              </select>
            </div>

            <div className="control-group">
              <div className="control-label">
                <span>Leg 2 Connecting Train (Junction → Destination)</span>
              </div>
              <select
                id="new-leg2-train"
                name="new-leg2-train"
                value={newLeg2Train}
                onChange={(e) => setNewLeg2Train(e.target.value)}
              >
                {compatibleLeg2Trains.map((t) => (
                  <option key={t.train_number} value={t.train_number}>
                    {t.train_number} · {t.train_name} ({t.origin} → {t.destination}, {formatClock(t.scheduled_dep_min)})
                  </option>
                ))}
              </select>
            </div>

            <div className="control-group">
              <div className="control-label">
                <span>Mobility / Luggage Transfer Profile</span>
              </div>
              <select
                id="new-mobility-profile"
                name="new-mobility-profile"
                value={newMobility}
                onChange={(e) => setNewMobility(e.target.value as MobilityProfile)}
              >
                <option value="standard">Standard</option>
                <option value="heavy_luggage">Heavy Luggage (+35% walk/FOB time)</option>
                <option value="elderly_assisted">Elderly / Assisted (+65% walk/FOB time)</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={handleCreateTrip} disabled={busy}>
                Create &amp; Start Monitoring
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
