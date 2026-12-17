export type RiskLevel = 'SAFE' | 'WATCH' | 'AT_RISK' | 'MISSED';
export type MobilityProfile = 'standard' | 'heavy_luggage' | 'elderly_assisted';

export interface StationInfo {
  code: string;
  name: string;
  city: string;
  fog_zone: string;
  default_fog_severity: number;
  platforms: number;
  base_transfer_min: number;
  fob_penalty_min: number;
}

export interface TrainServiceInfo {
  train_number: string;
  train_name: string;
  origin: string;
  destination: string;
  scheduled_dep_min: number;
  scheduled_arr_min: number;
  default_platform: string;
  corridor: string;
  fog_reliability: number;
  train_class: string;
  seat_hint?: string;
}

export interface DemoScenario {
  scenario_id: string;
  title: string;
  subtitle: string;
}

export interface TransferBreakdown {
  base_walk_min: number;
  fob_crossing_min: number;
  mobility_extra_min: number;
  fog_congestion_buffer_min: number;
  total_required_min: number;
  same_concourse: boolean;
  explanation: string;
}

export interface DelayEstimate {
  reported_delay_min: number;
  minutes_since_update: number;
  fog_severity: number;
  signal_quality: string;
  expected_drift_min: number;
  expected_delay_min: number;
  p80_delay_min: number;
  p95_delay_min: number;
  std_dev_min: number;
  staleness_label: 'FRESH' | 'PATCHY' | 'BLACKOUT';
}

export interface AlertDecision {
  should_notify: boolean;
  alert_severity: string;
  reason: string;
  suppressed_by_hysteresis: boolean;
  cooldown_remaining_min: number;
}

export interface ConnectionEvaluation {
  risk_level: RiskLevel;
  catch_probability: number;
  miss_probability: number;
  scheduled_layover_min: number;
  expected_margin_min: number;
  p80_worst_case_margin_min: number;
  estimated_leg1_arrival_min: number;
  estimated_leg1_arrival_str: string;
  estimated_leg2_departure_min: number;
  estimated_leg2_departure_str: string;
  transfer: TransferBreakdown;
  leg1_estimate: DelayEstimate;
  leg2_estimate: DelayEstimate;
  alert_decision: AlertDecision;
  confidence_score: number;
  summary_reasons: string[];
}

export interface FallbackService {
  train_number: string;
  train_name: string;
  train_class: string;
  origin: string;
  destination: string;
  departure_min: number;
  departure_str: string;
  arrival_str: string;
  departure_platform: string;
  wait_after_leg1_min: number;
  required_transfer_min: number;
  buffer_after_transfer_min: number;
  fog_reliability: number;
  seat_hint: string;
  confidence_tag: string;
  rank_score: number;
}

export interface CommuterBriefing {
  engine: string;
  strands_sdk_installed: boolean;
  live_llm_used: boolean;
  headline: string;
  recommended_action: string;
  checklist: string[];
}

export interface LegTelemetry {
  reported_delay_min: number;
  minutes_since_update: number;
  fog_severity: number;
  signal_quality: string;
  last_station?: string;
}

export interface TripRecord {
  trip_id: string;
  status: string;
  passenger_name: string;
  origin: string;
  junction: string;
  destination: string;
  mobility_profile: MobilityProfile;
  leg1: {
    train_number: string;
    train_name: string;
    scheduled_dep_min: number;
    scheduled_arr_min: number;
    arrival_platform: string;
  };
  leg2: {
    train_number: string;
    train_name: string;
    scheduled_dep_min: number;
    scheduled_arr_min: number;
    departure_platform: string;
  };
  last_alert_level: string | null;
  last_alert_at: string | null;
  latest_evaluation: ConnectionEvaluation;
  latest_fallbacks: FallbackService[];
  latest_briefing: CommuterBriefing;
  latest_telemetry: {
    leg1: LegTelemetry;
    leg2: LegTelemetry;
  };
}

export interface AlertRecord {
  alert_id: string;
  trip_id: string;
  risk_level: RiskLevel;
  severity: string;
  reason: string;
  headline: string;
  recommended_action: string;
  catch_probability: number;
  expected_margin_min: number;
  created_at: string;
}

export interface WeatherInfo {
  station_code: string;
  station_name: string;
  source: string;
  temperature_c: number;
  visibility_m: number;
  weather_code: number;
  cloud_cover_pct: number;
  fog_severity: number;
  condition_label: string;
  fetched_at: string;
}

export interface AwsInspectorSnapshot {
  storage_backend: string;
  tables: Record<string, number | string>;
  sns: {
    topic_arn: string;
    subscribers: Array<{ email?: string; status?: string; subscription_arn?: string }>;
  };
  eventbridge: {
    rule_name: string;
    schedule_expression: string;
    recent_ticks: Array<{
      timestamp: string;
      source: string;
      trips_evaluated: number;
      alerts_sent: number;
    }>;
  };
  strands: {
    sdk_installed: boolean;
    tool_name: string;
    mode: string;
  };
}
