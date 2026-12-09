import type { PlayerAttributes } from '../types';
import {
  RADAR_CENTER_X,
  RADAR_CENTER_Y,
  RADAR_GRID_LEVELS,
  RADAR_MAX_RADIUS,
  RADAR_VIEWBOX_HEIGHT,
  RADAR_VIEWBOX_WIDTH,
  computeRadarGeometry,
  roundRadarCoord,
} from './radarGeometry';

interface RadarChartProps {
  attributes: PlayerAttributes;
  ariaLabel?: string;
  className?: string;
}

export function RadarChart({ attributes, ariaLabel, className }: RadarChartProps) {
  const geometry = computeRadarGeometry(attributes);
  const summaryText = geometry.vertices.map((v) => `${v.label} ${v.displayText}`).join(' / ');
  const resolvedLabel = ariaLabel ?? `选手六维能力雷达图（1.0-10.0）：${summaryText}`;

  return (
    <svg
      viewBox={`0 0 ${RADAR_VIEWBOX_WIDTH} ${RADAR_VIEWBOX_HEIGHT}`}
      width={RADAR_VIEWBOX_WIDTH}
      height={RADAR_VIEWBOX_HEIGHT}
      role="img"
      aria-label={resolvedLabel}
      className={className ?? 'h-auto w-full select-none'}
    >
      <title>{resolvedLabel}</title>

      {/* Concentric hexagon grid rings (2.0 / 4.0 / 6.0 / 8.0 / 10.0) */}
      <g aria-hidden="true">
        {geometry.gridPolygons.map((points, idx) => (
          <polygon
            key={RADAR_GRID_LEVELS[idx]}
            points={points}
            fill={idx === geometry.gridPolygons.length - 1 ? 'rgba(18, 22, 27, 0.55)' : 'none'}
            stroke={idx === geometry.gridPolygons.length - 1 ? '#3a4656' : '#2a333f'}
            strokeWidth="1"
          />
        ))}

        {/* Radial axis spokes */}
        {geometry.vertices.map((v) => (
          <line
            key={`spoke_${v.key}`}
            x1={RADAR_CENTER_X}
            y1={RADAR_CENTER_Y}
            x2={v.outerX}
            y2={v.outerY}
            stroke="#2a333f"
            strokeWidth="1"
          />
        ))}

        {/* Scale ring markers along top axis */}
        {[4, 8, 10].map((mark) => {
          const y = roundRadarCoord(RADAR_CENTER_Y - (mark / 10) * RADAR_MAX_RADIUS);
          return (
            <text
              key={mark}
              x={RADAR_CENTER_X + 4}
              y={y + 3}
              fill="#8695a6"
              fontSize="11"
              className="font-num"
            >
              {mark}
            </text>
          );
        })}
      </g>

      {/* Player six-attribute data polygon */}
      <polygon
        data-testid="radar-data-polygon"
        points={geometry.polygonPoints}
        fill="rgba(59, 125, 181, 0.24)"
        stroke="#3b7db5"
        strokeWidth="1.5"
        strokeLinejoin="miter"
      />

      {/* Crisp square vertex markers */}
      <g aria-hidden="true">
        {geometry.vertices.map((v) => (
          <rect
            key={`pt_${v.key}`}
            x={roundRadarCoord(v.x - 2.5)}
            y={roundRadarCoord(v.y - 2.5)}
            width="5"
            height="5"
            fill="#3b7db5"
            stroke="#12161b"
            strokeWidth="1"
          />
        ))}
      </g>

      {/* Outer labels with aligned tabular numeric values */}
      <g>
        {geometry.vertices.map((v, idx) => {
          const isTop = idx === 0;
          const isBottom = idx === 3;
          const yOffset = isTop ? -3 : isBottom ? 6 : 0;

          return (
            <g key={`lbl_${v.key}`}>
              <text
                x={v.labelX}
                y={roundRadarCoord(v.labelY + yOffset - 4)}
                textAnchor={v.textAnchor}
                fill="#9aa7b5"
                fontSize="11"
                fontWeight="500"
              >
                {v.label}
              </text>
              <text
                x={v.labelX}
                y={roundRadarCoord(v.labelY + yOffset + 9)}
                textAnchor={v.textAnchor}
                fill="#e6ebf1"
                fontSize="11"
                fontWeight="600"
                className="font-num"
              >
                {v.displayText}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
