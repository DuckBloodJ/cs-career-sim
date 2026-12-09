import type { AttributeKey, PlayerAttributes } from '../types';

export interface RadarAxisSpec {
  key: AttributeKey;
  label: string;
  code: string;
}

export const RADAR_AXES: readonly RadarAxisSpec[] = [
  { key: 'aim', label: '瞄准', code: 'AIM' },
  { key: 'sense', label: '思路', code: 'SNS' },
  { key: 'clutch', label: '残局', code: 'CLT' },
  { key: 'utility', label: '道具', code: 'UTL' },
  { key: 'comms', label: '沟通', code: 'COM' },
  { key: 'mentality', label: '心态', code: 'MNT' },
];

export const RADAR_VIEWBOX_WIDTH = 260;
export const RADAR_VIEWBOX_HEIGHT = 236;
export const RADAR_CENTER_X = 130;
export const RADAR_CENTER_Y = 118;
export const RADAR_MAX_RADIUS = 72;

export const RADAR_GRID_LEVELS = [0.2, 0.4, 0.6, 0.8, 1] as const;
const LABEL_RADIUS_OFFSET = 26;

export interface RadarVertex {
  key: AttributeKey;
  label: string;
  code: string;
  raw: number;
  displayValue: number;
  displayText: string;
  x: number;
  y: number;
  outerX: number;
  outerY: number;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'middle' | 'end';
}

export interface RadarGeometry {
  vertices: RadarVertex[];
  polygonPoints: string;
  gridPolygons: string[];
}

export function roundRadarCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Maps backend 0-100 attribute scores to the 1.0-10.0 radar display scale.
 * Matches SetupView/DestinyRoulette (raw / 10) while clamping cleanly within [1.0, 10.0].
 */
export function scaleAttributeToDisplay(raw: number): number {
  if (!Number.isFinite(raw)) return 1;
  const scaled = raw / 10;
  const clamped = Math.max(1, Math.min(10, scaled));
  return Math.round(clamped * 10) / 10;
}

function axisAngleRad(index: number): number {
  return -Math.PI / 2 + (index * Math.PI) / 3;
}

export function computeRadarGeometry(
  attributes: PlayerAttributes,
  cx = RADAR_CENTER_X,
  cy = RADAR_CENTER_Y,
  maxRadius = RADAR_MAX_RADIUS,
): RadarGeometry {
  const vertices: RadarVertex[] = RADAR_AXES.map((axis, idx) => {
    const angle = axisAngleRad(idx);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const raw = attributes[axis.key];
    const displayValue = scaleAttributeToDisplay(raw);
    const ratio = displayValue / 10;
    const radius = ratio * maxRadius;

    const x = roundRadarCoord(cx + cos * radius);
    const y = roundRadarCoord(cy + sin * radius);
    const outerX = roundRadarCoord(cx + cos * maxRadius);
    const outerY = roundRadarCoord(cy + sin * maxRadius);

    const labelRadius = maxRadius + LABEL_RADIUS_OFFSET;
    const labelX = roundRadarCoord(cx + cos * labelRadius);
    const labelY = roundRadarCoord(cy + sin * labelRadius);

    let textAnchor: 'start' | 'middle' | 'end' = 'middle';
    if (cos > 0.25) textAnchor = 'start';
    else if (cos < -0.25) textAnchor = 'end';

    return {
      key: axis.key,
      label: axis.label,
      code: axis.code,
      raw,
      displayValue,
      displayText: displayValue.toFixed(1),
      x,
      y,
      outerX,
      outerY,
      labelX,
      labelY,
      textAnchor,
    };
  });

  const polygonPoints = vertices.map((v) => `${v.x},${v.y}`).join(' ');

  const gridPolygons = RADAR_GRID_LEVELS.map((level) =>
    RADAR_AXES.map((_, idx) => {
      const angle = axisAngleRad(idx);
      const gx = roundRadarCoord(cx + Math.cos(angle) * maxRadius * level);
      const gy = roundRadarCoord(cy + Math.sin(angle) * maxRadius * level);
      return `${gx},${gy}`;
    }).join(' '),
  );

  return { vertices, polygonPoints, gridPolygons };
}
