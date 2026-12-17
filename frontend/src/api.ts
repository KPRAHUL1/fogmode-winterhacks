import type {
  AlertRecord,
  AwsInspectorSnapshot,
  DemoScenario,
  LegTelemetry,
  MobilityProfile,
  StationInfo,
  TrainServiceInfo,
  TripRecord,
  WeatherInfo,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE || '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchNetwork() {
  return request<{
    stations: StationInfo[];
    trains: TrainServiceInfo[];
    scenarios: DemoScenario[];
  }>('/api/network');
}

export function fetchTrips() {
  return request<{ trips: TripRecord[] }>('/api/trips');
}

export function createTrip(payload: {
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
  leg1_telemetry?: LegTelemetry;
  leg2_telemetry?: LegTelemetry;
}) {
  return request<{ trip: TripRecord; sns_dispatched: boolean }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loadScenario(scenarioId: string) {
  return request<{ trip: TripRecord }>(`/api/scenarios/${scenarioId}/load`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function simulateTrip(
  tripId: string,
  payload: {
    leg1_telemetry?: LegTelemetry;
    leg2_telemetry?: LegTelemetry;
    arrival_platform?: string;
    departure_platform?: string;
    mobility_profile?: MobilityProfile;
    reset_cooldown?: boolean;
  },
) {
  return request<{ trip: TripRecord; sns_dispatched: boolean }>(`/api/trips/${tripId}/simulate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchAlerts(tripId?: string) {
  const qs = tripId ? `?trip_id=${encodeURIComponent(tripId)}` : '';
  return request<{ alerts: AlertRecord[] }>(`/api/alerts${qs}`);
}

export function triggerMonitorSweep() {
  return request<{
    timestamp: string;
    source: string;
    trips_evaluated: number;
    alerts_sent: number;
  }>('/api/monitor/tick', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function syncLiveWeather(tripId: string) {
  return request<{ weather: WeatherInfo; trip: TripRecord; sns_dispatched: boolean }>(
    '/api/weather/sync',
    {
      method: 'POST',
      body: JSON.stringify({ trip_id: tripId }),
    },
  );
}

export function subscribeSnsEmail(email: string) {
  return request<{ subscription: { email: string; status: string; subscription_arn: string } }>(
    '/api/alerts/subscribe',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
  );
}

export function fetchAwsInspector() {
  return request<AwsInspectorSnapshot>('/api/aws/inspector');
}

export function rerouteTrip(tripId: string, trainNumber: string) {
  return request<{ trip: TripRecord; sns_dispatched: boolean }>(`/api/trips/${tripId}/reroute`, {
    method: 'POST',
    body: JSON.stringify({ train_number: trainNumber }),
  });
}

export function deleteTrip(tripId: string) {
  return request<{ deleted: string }>(`/api/trips/${tripId}`, {
    method: 'DELETE',
  });
}
