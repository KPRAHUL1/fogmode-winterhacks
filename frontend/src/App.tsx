import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronDown,
  CloudSun,
  Layers,
  Plus,
  Radio,
  RefreshCw,
  Sliders,
  TrainFront,
} from 'lucide-react';
import {
  createTrip,
  fetchAlerts,
  fetchAwsInspector,
  fetchNetwork,
  fetchTrips,
  loadScenario,
  rerouteTrip,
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
      return '#0d7a5f';
    case 'WATCH':
      return '#b45309';
    case 'AT_RISK':
      return '#c2410c';
    case 'MISSED':
      return '#be123c';
  }
}

type InspectorTab = 'simulator' | 'alerts' | 'aws';
type BusyAction = 'sweep' | 'weather' | 'sim' | 'reroute' | 'sub' | 'create' | 'scenario' | null;

const TABS: InspectorTab[] = ['simulator', 'alerts', 'aws'];

function readInitialUrlState(): { trip: string; tab: InspectorTab } {
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  const validTab: InspectorTab =
    tabParam === 'alerts' || tabParam === 'aws' || tabParam === 'simulator' ? tabParam : 'simulator';
  return {
    trip: params.get('trip') || '',
    tab: validTab,
  };
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);

  const [stations, setStations] = useState<StationInfo[]>([]);
  const [trains, setTrains] = useState<TrainServiceInfo[]>([]);
  const [scenarios, setScenarios] = useState<DemoScenario[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string>(initialUrl.trip);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [inspector, setInspector] = useState<AwsInspectorSnapshot | null>(null);
  const [liveWeather, setLiveWeather] = useState<WeatherInfo | null>(null);
  const [subEmail, setSubEmail] = useState<string>('');
  const [activeTab, setActiveTab] = useState<InspectorTab>(initialUrl.tab);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [switchingTrain, setSwitchingTrain] = useState<string>('');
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

  const isBusy = busyAction !== null;

  const selectedTrip = useMemo(
    () => trips.find((t) => t.trip_id === selectedTripId) || trips[0] || null,
    [trips, selectedTripId],
  );

  // Keep URL query state synchronized with selected trip and panel tab
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (selectedTrip?.trip_id) {
      params.set('trip', selectedTrip.trip_id);
    }
    params.set('tab', activeTab);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', nextUrl);
  }, [selectedTrip?.trip_id, activeTab]);

  // Close modal on Escape key per Web Interface Guidelines
  useEffect(() => {
    if (!showCreateModal) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreateModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showCreateModal]);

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
        const resolved = tripRes.trips.find((t) => t.trip_id === targetId) || tripRes.trips[0] || null;
        if (resolved) {
          setSelectedTripId(resolved.trip_id);
          syncControlsFromTrip(resolved);
        }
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
    setBusyAction('scenario');
    try {
      const res = await loadScenario(scenarioId);
      await refreshAll(res.trip.trip_id);
      syncControlsFromTrip(res.trip);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load scenario');
    } finally {
      setBusyAction(null);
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
    setBusyAction('sim');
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
      setBusyAction(null);
    }
  };

  const handleRerouteToFallback = async (trainNumber: string) => {
    if (!selectedTrip) return;
    setBusyAction('reroute');
    setSwitchingTrain(trainNumber);
    try {
      const res = await rerouteTrip(selectedTrip.trip_id, trainNumber);
      setTrips((prev) => prev.map((t) => (t.trip_id === res.trip.trip_id ? res.trip : t)));
      syncControlsFromTrip(res.trip);
      const [alertRes, inspRes] = await Promise.all([fetchAlerts(), fetchAwsInspector()]);
      setAlerts(alertRes.alerts);
      setInspector(inspRes);
      setSweepBanner(
        `Switched Leg 2 to ${res.trip.leg2.train_number} ${res.trip.leg2.train_name} — status ${res.trip.latest_evaluation.risk_level} (${Math.round(res.trip.latest_evaluation.catch_probability * 100)}% catch odds).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not switch fallback train');
    } finally {
      setBusyAction(null);
      setSwitchingTrain('');
    }
  };

  const handleEventBridgeSweep = async () => {
    setBusyAction('sweep');
    try {
      const res = await triggerMonitorSweep();
      setSweepBanner(
        `EventBridge Sweep: evaluated ${res.trips_evaluated} trip(s), dispatched ${res.alerts_sent} SNS alert(s).`,
      );
      await refreshAll(selectedTrip?.trip_id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sweep failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncLiveWeather = async () => {
    if (!selectedTrip) return;
    setBusyAction('weather');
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
      setBusyAction(null);
    }
  };

  const handleSubscribeEmail = async () => {
    if (!subEmail.trim()) return;
    setBusyAction('sub');
    try {
      const res = await subscribeSnsEmail(subEmail.trim());
      setSubEmail('');
      setSweepBanner(`SNS Subscription (${res.subscription.status}): ${res.subscription.email}`);
      const inspRes = await fetchAwsInspector();
      setInspector(inspRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SNS subscription failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateTrip = async () => {
    const leg1Svc = trains.find((t) => t.train_number === newLeg1Train);
    const leg2Svc = trains.find((t) => t.train_number === newLeg2Train);
    if (!leg1Svc || !leg2Svc) return;
    setBusyAction('create');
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
      setBusyAction(null);
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.indexOf(activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(TABS[(idx + 1) % TABS.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length]);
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

  const transferTotal = evalData?.transfer.total_required_min || 1;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-wrap">
          <div className="brand-mark">
            <TrainFront size={18} />
          </div>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">FogMode</h1>
              <span className="brand-env">WINTER DISPATCH · IN</span>
            </div>
            <p className="brand-sub">
              Multi-leg winter connection risk under patchy telemetry &amp; variable platform transfers
            </p>
          </div>
        </div>

        <div className="topbar-actions">
          <button className="btn" onClick={handleEventBridgeSweep} disabled={isBusy}>
            <RefreshCw size={14} />
            {busyAction === 'sweep' ? 'Running Sweep…' : 'Run EventBridge Sweep'}
          </button>
          <button className="btn" onClick={handleSyncLiveWeather} disabled={isBusy || !selectedTrip}>
            <CloudSun size={14} />
            {busyAction === 'weather' ? 'Syncing Weather…' : 'Sync Live Fog Weather'}
          </button>
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <Plus size={14} />
            New Trip…
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="notice-strip notice-error" role="alert">
          <span>
            <strong>Connection Error:</strong> {errorMsg}
          </span>
        </div>
      )}

      {sweepBanner && (
        <div className="notice-strip" role="status" aria-live="polite">
          <span className="tabular">{sweepBanner}</span>
          <button
            className="btn btn-subtle btn-xs"
            onClick={() => setSweepBanner('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scenario Switcher */}
      <section className="scenario-bar" aria-label="Preset winter fog scenarios">
        {scenarios.map((sc) => {
          const isActive = selectedTrip?.trip_id === `demo-${sc.scenario_id}`;
          return (
            <button
              key={sc.scenario_id}
              className={`scenario-tab ${isActive ? 'active' : ''}`}
              onClick={() => handleLoadScenario(sc.scenario_id)}
              disabled={isBusy}
            >
              <div className="scenario-title">{sc.title}</div>
              <div className="scenario-sub">{sc.subtitle}</div>
            </button>
          );
        })}
      </section>

      {/* Active Trip Switcher when multiple trips exist */}
      {trips.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {trips.map((t) => (
            <button
              key={t.trip_id}
              className={`btn btn-xs ${selectedTrip?.trip_id === t.trip_id ? 'btn-primary' : 'btn-subtle'}`}
              onClick={() => {
                setSelectedTripId(t.trip_id);
                syncControlsFromTrip(t);
              }}
            >
              <span className="mono">
                {t.origin}→{t.junction}→{t.destination}
              </span>
              <span>· {t.latest_evaluation.risk_level}</span>
            </button>
          ))}
        </div>
      )}

      {selectedTrip && evalData && (
        <main className="workspace-grid">
          {/* LEFT WORKSPACE: Journey Status, Track Schematic, Transfer Anatomy, Departure Board */}
          <div className="col-stack">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <div className="route-hero-code mono">
                    <span>{selectedTrip.origin}</span>
                    <ArrowRight size={16} color="#767d8c" />
                    <span>{selectedTrip.junction}</span>
                    <ArrowRight size={16} color="#767d8c" />
                    <span>{selectedTrip.destination}</span>
                  </div>
                  <div className="meta-line">
                    Passenger <strong>{selectedTrip.passenger_name}</strong> · Junction{' '}
                    <strong>{stationMap[selectedTrip.junction]?.name || selectedTrip.junction}</strong> ·{' '}
                    Transfer mode: <strong>{selectedTrip.mobility_profile.replace('_', ' ')}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {liveWeather && liveWeather.station_code === selectedTrip.junction && (
                    <span className="brand-env tabular" title={`Source: ${liveWeather.source}`}>
                      {liveWeather.temperature_c}°C · Vis {liveWeather.visibility_m}m
                    </span>
                  )}
                  <span className={`signal-tag staleness-${evalData.leg1_estimate.staleness_label}`}>
                    <Radio size={11} />
                    {evalData.leg1_estimate.staleness_label} ({Math.round(evalData.leg1_estimate.minutes_since_update)}m)
                  </span>
                  <span className={`signal-tag risk-${evalData.risk_level}`}>{evalData.risk_level}</span>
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

              <div className="metrics-strip">
                <div className="metric-cell">
                  <div className="metric-label">Catch Odds</div>
                  <div className="metric-val" style={{ color: riskColor(evalData.risk_level) }}>
                    {Math.round(evalData.catch_probability * 100)}%
                  </div>
                  <div className="metric-sub tabular">Conf {Math.round(evalData.confidence_score * 100)}%</div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Net Margin</div>
                  <div className="metric-val">
                    {evalData.expected_margin_min >= 0 ? '+' : ''}
                    {evalData.expected_margin_min}m
                  </div>
                  <div className="metric-sub tabular">P80: {evalData.p80_worst_case_margin_min}m</div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Leg 1 Delay</div>
                  <div className="metric-val">+{evalData.leg1_estimate.expected_delay_min}m</div>
                  <div className="metric-sub tabular">
                    {evalData.leg1_estimate.reported_delay_min}m + {evalData.leg1_estimate.expected_drift_min}m drift
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Xfer Needed</div>
                  <div className="metric-val">{evalData.transfer.total_required_min}m</div>
                  <div className="metric-sub tabular">
                    PF {selectedTrip.leg1.arrival_platform} → PF {selectedTrip.leg2.departure_platform}
                  </div>
                </div>
              </div>

              {briefing && (
                <div className={`verdict-callout ${evalData.risk_level}`}>
                  <div className="verdict-top">
                    <span className="muted-xs mono" style={{ fontWeight: 600 }}>
                      ACTION BRIEFING · {briefing.engine.toUpperCase()}
                    </span>
                  </div>
                  <p className="verdict-headline">{briefing.headline}</p>
                  <p className="verdict-body">{briefing.recommended_action}</p>
                  <div className="checklist-row">
                    {briefing.checklist.map((item, idx) => (
                      <span key={idx} className="checklist-chip tabular">
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Leg 1 & Leg 2 Timings */}
              <div className="leg-pair-grid">
                <div className="leg-box">
                  <div className="leg-kicker">Leg 1 · Incoming</div>
                  <div className="leg-title">
                    <span className="mono">{selectedTrip.leg1.train_number}</span> · {selectedTrip.leg1.train_name}
                  </div>
                  <div className="leg-times tabular">
                    Sched {formatClock(selectedTrip.leg1.scheduled_arr_min)} → Est{' '}
                    <strong>{evalData.estimated_leg1_arrival_str}</strong> · PF {selectedTrip.leg1.arrival_platform}
                  </div>
                </div>
                <div className="leg-box">
                  <div className="leg-kicker">Leg 2 · Onward</div>
                  <div className="leg-title">
                    <span className="mono">{selectedTrip.leg2.train_number}</span> · {selectedTrip.leg2.train_name}
                  </div>
                  <div className="leg-times tabular">
                    Sched {formatClock(selectedTrip.leg2.scheduled_dep_min)} → Est{' '}
                    <strong>{evalData.estimated_leg2_departure_str}</strong> · PF {selectedTrip.leg2.departure_platform}
                  </div>
                </div>
              </div>

              {/* Transfer Time Proportional Bar */}
              <div className="transfer-box">
                <div className="transfer-head">
                  <strong>
                    Transfer Anatomy at {selectedTrip.junction} ({evalData.transfer.total_required_min} min)
                  </strong>
                  <span className="muted-xs tabular">
                    Sched layover: {evalData.scheduled_layover_min}m
                  </span>
                </div>
                <div className="stacked-bar" aria-label="Transfer duration breakdown">
                  <div
                    className="seg-walk"
                    style={{ width: `${(evalData.transfer.base_walk_min / transferTotal) * 100}%` }}
                  />
                  <div
                    className="seg-fob"
                    style={{ width: `${(evalData.transfer.fob_crossing_min / transferTotal) * 100}%` }}
                  />
                  <div
                    className="seg-mob"
                    style={{ width: `${(evalData.transfer.mobility_extra_min / transferTotal) * 100}%` }}
                  />
                  <div
                    className="seg-fog"
                    style={{ width: `${(evalData.transfer.fog_congestion_buffer_min / transferTotal) * 100}%` }}
                  />
                </div>
                <div className="legend-row tabular">
                  <span>
                    <span className="legend-dot seg-walk" />
                    Walk {evalData.transfer.base_walk_min}m
                  </span>
                  <span>
                    <span className="legend-dot seg-fob" />
                    FOB {evalData.transfer.fob_crossing_min}m
                  </span>
                  <span>
                    <span className="legend-dot seg-mob" />
                    Mobility +{evalData.transfer.mobility_extra_min}m
                  </span>
                  <span>
                    <span className="legend-dot seg-fog" />
                    Fog crowd +{evalData.transfer.fog_congestion_buffer_min}m
                  </span>
                </div>
              </div>

              <details className="diag-details">
                <summary className="diag-summary">
                  <span>Risk Calculation Factors ({evalData.summary_reasons.length})</span>
                  <ChevronDown size={14} />
                </summary>
                <ul className="reason-list" style={{ marginTop: 8 }}>
                  {evalData.summary_reasons.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </details>
            </section>

            {/* Fallback Departure Board */}
            <section className="panel">
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <h2 className="panel-title">
                  Next Viable Connections · {selectedTrip.junction} → {selectedTrip.destination}
                </h2>
                <span className="muted-xs">Ranked by post-transfer margin &amp; winter reliability</span>
              </div>

              {fallbacks.length === 0 ? (
                <div className="muted-xs">
                  No same-corridor fallback services remaining within window for this arrival estimate.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="dispatch-table">
                    <thead>
                      <tr>
                        <th>Train</th>
                        <th>Service</th>
                        <th>Departs</th>
                        <th>PF</th>
                        <th>Buffer</th>
                        <th>Fog Rel.</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fallbacks.map((fb) => (
                        <tr key={fb.train_number}>
                          <td className="mono" style={{ fontWeight: 600 }}>
                            {fb.train_number}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{fb.train_name}</div>
                            <div className="muted-xs">
                              {fb.train_class} · {fb.seat_hint}
                            </div>
                          </td>
                          <td className="mono">
                            <div>{fb.departure_str}</div>
                            <div className="muted-xs">Arr {fb.arrival_str}</div>
                          </td>
                          <td className="mono">PF {fb.departure_platform}</td>
                          <td>
                            <span
                              className={`signal-tag ${
                                fb.buffer_after_transfer_min >= 18
                                  ? 'risk-SAFE'
                                  : fb.buffer_after_transfer_min >= 5
                                    ? 'risk-WATCH'
                                    : 'risk-AT_RISK'
                              }`}
                            >
                              {fb.buffer_after_transfer_min >= 0 ? '+' : ''}
                              {fb.buffer_after_transfer_min}m
                            </span>
                          </td>
                          <td className="mono">{Math.round(fb.fog_reliability * 100)}%</td>
                          <td>
                            <button
                              className="btn btn-xs"
                              onClick={() => handleRerouteToFallback(fb.train_number)}
                              disabled={isBusy}
                            >
                              {switchingTrain === fb.train_number ? 'Switching…' : 'Switch'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT WORKSPACE: Tabbed Telemetry Lab / SNS Alert Log / AWS Pipeline */}
          <div className="col-stack">
            <div
              className="panel-tabs"
              role="tablist"
              aria-label="Operations control tabs"
              onKeyDown={handleTabKeyDown}
            >
              <button
                role="tab"
                id="tab-simulator"
                aria-selected={activeTab === 'simulator'}
                aria-controls="panel-simulator"
                className={`tab-btn ${activeTab === 'simulator' ? 'active' : ''}`}
                onClick={() => setActiveTab('simulator')}
              >
                <Sliders size={13} />
                Simulator
              </button>
              <button
                role="tab"
                id="tab-alerts"
                aria-selected={activeTab === 'alerts'}
                aria-controls="panel-alerts"
                className={`tab-btn ${activeTab === 'alerts' ? 'active' : ''}`}
                onClick={() => setActiveTab('alerts')}
              >
                <Bell size={13} />
                SNS Log ({alerts.length})
              </button>
              <button
                role="tab"
                id="tab-aws"
                aria-selected={activeTab === 'aws'}
                aria-controls="panel-aws"
                className={`tab-btn ${activeTab === 'aws' ? 'active' : ''}`}
                onClick={() => setActiveTab('aws')}
              >
                <Layers size={13} />
                AWS Stack
              </button>
            </div>

            {activeTab === 'simulator' && (
              <section
                id="panel-simulator"
                role="tabpanel"
                aria-labelledby="tab-simulator"
                className="panel"
              >
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">
                    <Activity size={15} />
                    Fog &amp; Patchy Telemetry Simulator
                  </h2>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  <button
                    className="btn btn-xs"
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
                    disabled={isBusy}
                  >
                    Clear Morning
                  </button>
                  <button
                    className="btn btn-xs"
                    style={{
                      borderColor: '#fde68a',
                      background: '#fffbeb',
                      color: '#b45309',
                    }}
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
                    disabled={isBusy}
                  >
                    Inject 45m Fog Blackout
                  </button>
                  <button
                    className="btn btn-xs"
                    style={{
                      borderColor: '#fecdd3',
                      background: '#fff1f2',
                      color: '#be123c',
                    }}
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
                    disabled={isBusy}
                  >
                    Severe Delay (Missed)
                  </button>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <label htmlFor="sim-leg1-delay">Leg 1 Reported Delay</label>
                    <span className="mono">+{leg1Delay}m</span>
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
                    <label htmlFor="sim-leg1-stale">Telemetry Staleness (Ping Age)</label>
                    <span className="mono">{leg1Stale}m</span>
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
                    <label htmlFor="sim-fog-severity">Corridor Fog Severity</label>
                    <span className="mono">{Math.round(fogSeverity * 100)}%</span>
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
                    <label htmlFor="sim-leg2-delay">Leg 2 Departure Delay</label>
                    <span className="mono">+{leg2Delay}m</span>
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

                <div className="control-group">
                  <div className="control-label">
                    <span>GPS Signal Quality</span>
                  </div>
                  <div className="segmented" role="group" aria-label="GPS Signal Quality">
                    {[
                      { id: 'good', label: 'Good' },
                      { id: 'degraded', label: 'Degraded' },
                      { id: 'patchy', label: 'Patchy' },
                      { id: 'lost', label: 'Lost' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={leg1Signal === opt.id}
                        className={`seg-btn ${leg1Signal === opt.id ? 'active' : ''}`}
                        onClick={() => setLeg1Signal(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span>Passenger Mobility Profile</span>
                  </div>
                  <div className="segmented" role="group" aria-label="Passenger Mobility Profile">
                    {[
                      { id: 'standard', label: 'Standard' },
                      { id: 'heavy_luggage', label: 'Heavy Bags' },
                      { id: 'elderly_assisted', label: 'Elderly' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={mobility === opt.id}
                        className={`seg-btn ${mobility === opt.id ? 'active' : ''}`}
                        onClick={() => setMobility(opt.id as MobilityProfile)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="two-col" style={{ marginBottom: 14 }}>
                  <div className="control-group" style={{ marginBottom: 0 }}>
                    <div className="control-label">
                      <label htmlFor="sim-arr-platform">Leg 1 Arrival PF</label>
                    </div>
                    <input
                      id="sim-arr-platform"
                      name="sim-arr-platform"
                      type="text"
                      className="mono"
                      value={arrPlatform}
                      onChange={(e) => setArrPlatform(e.target.value)}
                    />
                  </div>
                  <div className="control-group" style={{ marginBottom: 0 }}>
                    <div className="control-label">
                      <label htmlFor="sim-dep-platform">Leg 2 Departure PF</label>
                    </div>
                    <input
                      id="sim-dep-platform"
                      name="sim-dep-platform"
                      type="text"
                      className="mono"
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
                    disabled={isBusy}
                  >
                    {busyAction === 'sim' ? 'Applying…' : 'Apply & Re-Evaluate'}
                  </button>
                  <button
                    className="btn"
                    onClick={() => handleSimulate({ resetCooldown: true })}
                    disabled={isBusy}
                    title="Clear alert cooldown and re-evaluate"
                  >
                    Force Alert Check
                  </button>
                </div>

                <div className="feed-item" style={{ marginTop: 14 }}>
                  <div className="feed-top">
                    <span className="muted-xs" style={{ fontWeight: 700 }}>
                      HYSTERESIS GATE
                    </span>
                    <span className="signal-tag risk-WATCH" style={{ fontSize: '0.67rem' }}>
                      {evalData.alert_decision.should_notify
                        ? 'SNS DISPATCHED'
                        : evalData.alert_decision.suppressed_by_hysteresis
                          ? 'HELD BY HYSTERESIS'
                          : 'NO ALERT NEEDED'}
                    </span>
                  </div>
                  <div className="muted-xs">{evalData.alert_decision.reason}</div>
                </div>
              </section>
            )}

            {activeTab === 'alerts' && (
              <section
                id="panel-alerts"
                role="tabpanel"
                aria-labelledby="tab-alerts"
                className="panel"
              >
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">
                    <Bell size={15} />
                    Hysteresis Gate &amp; Amazon SNS Log
                  </h2>
                </div>

                <div className="feed-item" style={{ marginBottom: 12 }}>
                  <div className="feed-top">
                    <strong style={{ fontSize: '0.78rem' }}>Latest Alert Gate Decision</strong>
                    <span className="signal-tag risk-WATCH" style={{ fontSize: '0.67rem' }}>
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
                    aria-label="Email address for Amazon SNS alerts"
                    placeholder="Subscribe email to SNS alerts..."
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                  />
                  <button
                    className="btn"
                    onClick={handleSubscribeEmail}
                    disabled={isBusy || !subEmail.trim()}
                  >
                    {busyAction === 'sub' ? 'Subscribing…' : 'Subscribe'}
                  </button>
                </div>

                <div className="feed-list">
                  {alerts.length === 0 ? (
                    <div className="muted-xs">No SNS alerts published yet.</div>
                  ) : (
                    alerts.map((al) => (
                      <div key={al.alert_id} className="feed-item">
                        <div className="feed-top">
                          <span className={`signal-tag risk-${al.risk_level}`} style={{ fontSize: '0.68rem' }}>
                            {al.risk_level} · {Math.round(al.catch_probability * 100)}%
                          </span>
                          <span className="muted-xs mono">
                            {new Date(al.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.81rem', fontWeight: 600, marginBottom: 2 }}>{al.headline}</div>
                        <div className="muted-xs">{al.reason}</div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {activeTab === 'aws' && inspector && (
              <section
                id="panel-aws"
                role="tabpanel"
                aria-labelledby="tab-aws"
                className="panel"
              >
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">
                    <Layers size={15} />
                    AWS Serverless Pipeline
                  </h2>
                  <span className="brand-env">{inspector.storage_backend}</span>
                </div>

                <div className="metrics-strip" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 12 }}>
                  <div className="metric-cell">
                    <div className="metric-label">DynamoDB Trips</div>
                    <div className="metric-val">{inspector.tables.FogModeTrips}</div>
                    <div className="metric-sub">Telemetry: {inspector.tables.FogModeTelemetry}</div>
                  </div>
                  <div className="metric-cell" style={{ borderRight: 'none' }}>
                    <div className="metric-label">Alerts Logged</div>
                    <div className="metric-val">{inspector.tables.FogModeAlerts}</div>
                    <div className="metric-sub">SNS Subs: {inspector.sns.subscribers.length}</div>
                  </div>
                </div>

                <div className="feed-list">
                  <div className="feed-item">
                    <div className="feed-top">
                      <strong style={{ fontSize: '0.78rem' }}>Amazon EventBridge Schedule</strong>
                      <span className="signal-tag risk-SAFE">{inspector.eventbridge.schedule_expression}</span>
                    </div>
                    <div className="muted-xs mono">{inspector.eventbridge.rule_name}</div>
                  </div>
                  <div className="feed-item">
                    <div className="feed-top">
                      <strong style={{ fontSize: '0.78rem' }}>AWS Strands Agents SDK</strong>
                      <span className="signal-tag risk-SAFE">
                        {inspector.strands.sdk_installed ? 'ACTIVE' : 'FALLBACK'}
                      </span>
                    </div>
                    <div className="muted-xs mono">
                      Tool: {inspector.strands.tool_name} ({inspector.strands.mode})
                    </div>
                  </div>
                  <div className="feed-item">
                    <div className="feed-top">
                      <strong style={{ fontSize: '0.78rem' }}>Amazon SNS Topic</strong>
                    </div>
                    <div className="muted-xs mono" style={{ wordBreak: 'break-all' }}>
                      {inspector.sns.topic_arn}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        </main>
      )}

      {/* New Trip Modal */}
      {showCreateModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-trip-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(false);
          }}
        >
          <div className="modal-card">
            <div className="panel-head">
              <h3 id="new-trip-modal-title" className="panel-title">
                Monitor a New Multi-Leg Winter Trip
              </h3>
              <button className="btn btn-subtle btn-xs" onClick={() => setShowCreateModal(false)}>
                Close
              </button>
            </div>

            <div className="control-group">
              <div className="control-label">
                <label htmlFor="new-passenger-name">Passenger Name</label>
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
                <label htmlFor="new-leg1-train">Leg 1 Train (Origin → Transfer Junction)</label>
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
                <label htmlFor="new-leg2-train">Leg 2 Connecting Train (Junction → Destination)</label>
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
                <label htmlFor="new-mobility-profile">Mobility / Luggage Transfer Profile</label>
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
              <button className="btn btn-primary" onClick={handleCreateTrip} disabled={isBusy}>
                {busyAction === 'create' ? 'Creating…' : 'Create & Start Monitoring'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
