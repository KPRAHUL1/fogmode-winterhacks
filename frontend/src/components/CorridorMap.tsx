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
      return '#0d7a5f';
    case 'WATCH':
      return '#b45309';
    case 'AT_RISK':
      return '#c2410c';
    case 'MISSED':
      return '#be123c';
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
  const riskStroke = strokeForRisk(riskLevel);
  const isPatchy = stalenessLabel !== 'FRESH';
  const leg1Stroke = stalenessLabel === 'BLACKOUT' ? '#be123c' : isPatchy ? '#b45309' : '#111318';
  const fogBandWidth = Math.round(90 + fogSeverity * 150);

  return (
    <div
      style={{
        background: '#fafaf9',
        border: '1px solid #e1e3e8',
        borderRadius: 8,
        padding: '10px 14px',
        marginBottom: 14,
      }}
    >
      <svg viewBox="0 0 680 124" width="100%" height="124" role="img" aria-label="Winter rail corridor map">
        <defs>
          <pattern id="fogHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#cbd5e1" strokeWidth="1.5" />
          </pattern>
        </defs>

        {/* Subtle hatched fog zone across Leg 1 approach */}
        <rect
          x={220 - fogBandWidth / 2}
          y="22"
          width={fogBandWidth}
          height="66"
          rx="6"
          fill="url(#fogHatch)"
          opacity={Math.max(0.25, fogSeverity)}
        />
        <text
          x="220"
          y="16"
          textAnchor="middle"
          fill="#64748b"
          fontSize="9.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="600"
        >
          FOG CORRIDOR · {Math.round(fogSeverity * 100)}% DENSITY
        </text>

        {/* Milepost baseline ticks */}
        {[120, 170, 220, 270, 410, 470, 530].map((x) => (
          <line key={x} x1={x} y1="53" x2={x} y2="63" stroke="#d4d7df" strokeWidth="1.2" />
        ))}

        {/* Leg 1 track */}
        <line
          x1="70"
          y1="58"
          x2="340"
          y2="58"
          stroke={leg1Stroke}
          strokeWidth="3.5"
          strokeDasharray={isPatchy ? '7 5' : undefined}
          strokeLinecap="round"
        />
        <text
          x="205"
          y="44"
          textAnchor="middle"
          fill="#111318"
          fontSize="10.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="600"
        >
          {leg1Train} · {stalenessLabel}
        </text>

        {/* Leg 2 primary track */}
        <line
          x1="340"
          y1="58"
          x2="610"
          y2="58"
          stroke={riskStroke}
          strokeWidth="3.5"
          strokeDasharray={riskLevel === 'MISSED' ? '4 5' : undefined}
          strokeLinecap="round"
        />
        <text
          x="475"
          y="44"
          textAnchor="middle"
          fill={riskStroke}
          fontSize="10.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="600"
        >
          {leg2Train} · {riskLevel}
        </text>

        {/* Alternate fallback rail arc */}
        {(riskLevel === 'AT_RISK' || riskLevel === 'MISSED') && topFallback && (
          <>
            <path
              d="M 340 58 Q 475 106 610 58"
              fill="none"
              stroke="#0d7a5f"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <text
              x="475"
              y="112"
              textAnchor="middle"
              fill="#0d7a5f"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
              fontWeight="600"
            >
              ALT {topFallback.train_number} · DEP {topFallback.departure_str}
            </text>
          </>
        )}

        {/* Station markers */}
        <circle cx="70" cy="58" r="7" fill="#ffffff" stroke="#111318" strokeWidth="3" />
        <text
          x="70"
          y="83"
          textAnchor="middle"
          fill="#111318"
          fontSize="11.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="700"
        >
          {origin}
        </text>

        <rect
          x="332"
          y="50"
          width="16"
          height="16"
          rx="3"
          fill="#ffffff"
          stroke={riskStroke}
          strokeWidth="3"
        />
        <text
          x="340"
          y="83"
          textAnchor="middle"
          fill="#111318"
          fontSize="11.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="700"
        >
          {junction} (XFER)
        </text>

        <circle cx="610" cy="58" r="7" fill="#ffffff" stroke="#0d7a5f" strokeWidth="3" />
        <text
          x="610"
          y="83"
          textAnchor="middle"
          fill="#111318"
          fontSize="11.5"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="700"
        >
          {destination}
        </text>
      </svg>
    </div>
  );
}
