import type { FallbackService, RiskLevel } from '../types';

interface CorridorMapProps {
  origin: string;
  junction: string;
  destination: string;
  leg1Train: string;
  leg2Train: string;
  fogSeverity: number;
  stalenessLabel: 'FRESH' | 'PATCHY' | 'BLACKOUT';
  riskLevel: RiskLevel;
  topFallback: FallbackService | null;
}

function strokeForRisk(risk: RiskLevel): string {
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

export function CorridorMap({
  origin,
  junction,
  destination,
  leg1Train,
  leg2Train,
  fogSeverity,
  stalenessLabel,
  riskLevel,
  topFallback,
}: CorridorMapProps) {
  const fogOpacity = Math.min(0.65, Math.max(0.1, fogSeverity * 0.65));
  const riskStroke = strokeForRisk(riskLevel);
  const isPatchy = stalenessLabel !== 'FRESH';

  return (
    <div
      style={{
        background: '#0b1220',
        border: '1px solid #253654',
        borderRadius: 12,
        padding: '10px 14px',
        marginBottom: 14,
      }}
    >
      <svg viewBox="0 0 680 128" width="100%" height="128" role="img" aria-label="Winter rail corridor map">
        <defs>
          <radialGradient id="fogCloud" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#cbd5e1" stopOpacity={fogOpacity} />
            <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Winter fog bank around Leg 1 -> Junction */}
        <ellipse cx="265" cy="54" rx="145" ry="44" fill="url(#fogCloud)" />
        <text x="265" y="18" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="600">
          FOG BELT ({Math.round(fogSeverity * 100)}% SEVERITY)
        </text>

        {/* Leg 1 track */}
        <line
          x1="75"
          y1="62"
          x2="340"
          y2="62"
          stroke={isPatchy ? '#f59e0b' : '#38bdf8'}
          strokeWidth="4"
          strokeDasharray={isPatchy ? '8 6' : undefined}
          strokeLinecap="round"
        />
        <text x="205" y="50" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">
          Leg 1: {leg1Train} ({stalenessLabel})
        </text>

        {/* Leg 2 primary track */}
        <line
          x1="340"
          y1="62"
          x2="605"
          y2="62"
          stroke={riskStroke}
          strokeWidth="4"
          strokeDasharray={riskLevel === 'MISSED' ? '5 6' : undefined}
          strokeLinecap="round"
        />
        <text x="472" y="50" textAnchor="middle" fill={riskStroke} fontSize="11" fontWeight="700">
          Leg 2: {leg2Train} ({riskLevel})
        </text>

        {/* Fallback arc when risk is elevated */}
        {(riskLevel === 'AT_RISK' || riskLevel === 'MISSED') && topFallback && (
          <>
            <path
              d="M 340 62 Q 472 118 605 62"
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
            <text x="472" y="112" textAnchor="middle" fill="#6ee7b7" fontSize="10.5" fontWeight="700">
              Fallback: {topFallback.train_number} ({topFallback.departure_str})
            </text>
          </>
        )}

        {/* Origin node */}
        <circle cx="75" cy="62" r="10" fill="#0f1726" stroke="#38bdf8" strokeWidth="3" />
        <text x="75" y="88" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="700">
          {origin}
        </text>

        {/* Junction node */}
        <circle cx="340" cy="62" r="12" fill="#0f1726" stroke={riskStroke} strokeWidth="3.5" />
        <text x="340" y="88" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="700">
          {junction} (Xfer)
        </text>

        {/* Destination node */}
        <circle cx="605" cy="62" r="10" fill="#0f1726" stroke="#10b981" strokeWidth="3" />
        <text x="605" y="88" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="700">
          {destination}
        </text>
      </svg>
    </div>
  );
}
