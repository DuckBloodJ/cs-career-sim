import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMOJI_PATTERN } from '../../engine';
import type { PlayerAttributes } from '../../types';
import { RadarChart } from '../RadarChart';
import {
  RADAR_CENTER_X,
  RADAR_CENTER_Y,
  RADAR_MAX_RADIUS,
  RADAR_VIEWBOX_HEIGHT,
  RADAR_VIEWBOX_WIDTH,
  computeRadarGeometry,
  scaleAttributeToDisplay,
} from '../radarGeometry';

function parsePolygonPoints(pointsAttr: string): Array<{ x: number; y: number }> {
  return pointsAttr
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [xs, ys] = pair.split(',');
      return { x: Number(xs), y: Number(ys) };
    });
}

describe('RadarChart: 1.0-10.0 scaling and SVG polygon geometry', () => {
  it('maps backend 0, 10, 55, 100 (and invalid bounds) cleanly into 1.0-10.0 display scale', () => {
    expect(scaleAttributeToDisplay(0)).toBe(1.0);
    expect(scaleAttributeToDisplay(10)).toBe(1.0);
    expect(scaleAttributeToDisplay(55)).toBe(5.5);
    expect(scaleAttributeToDisplay(100)).toBe(10.0);

    // Resilience against out-of-range or NaN inputs
    expect(scaleAttributeToDisplay(-25)).toBe(1.0);
    expect(scaleAttributeToDisplay(145)).toBe(10.0);
    expect(scaleAttributeToDisplay(Number.NaN)).toBe(1.0);
  });

  it('produces geometrically accurate, NaN-free, in-bounds SVG polygon vertices across extremes and normal values', () => {
    const attrs: PlayerAttributes = {
      aim: 100,
      sense: 55,
      clutch: 10,
      utility: 0,
      comms: 78,
      mentality: 42,
    };

    const geometry = computeRadarGeometry(attrs);
    expect(geometry.vertices).toHaveLength(6);
    expect(geometry.gridPolygons).toHaveLength(5);

    expect(geometry.vertices.map((v) => v.displayText)).toEqual([
      '10.0',
      '5.5',
      '1.0',
      '1.0',
      '7.8',
      '4.2',
    ]);

    const points = parsePolygonPoints(geometry.polygonPoints);
    expect(points).toHaveLength(6);

    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      const vertex = geometry.vertices[i]!;
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(RADAR_VIEWBOX_WIDTH);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(RADAR_VIEWBOX_HEIGHT);

      const expectedRadius = (vertex.displayValue / 10) * RADAR_MAX_RADIUS;
      const actualRadius = Math.hypot(pt.x - RADAR_CENTER_X, pt.y - RADAR_CENTER_Y);
      expect(actualRadius).toBeCloseTo(expectedRadius, 1);
    }

    // Top axis (aim = 100 -> 10.0) sits directly above center at max radius
    expect(points[0]!.x).toBeCloseTo(RADAR_CENTER_X, 2);
    expect(points[0]!.y).toBeCloseTo(RADAR_CENTER_Y - RADAR_MAX_RADIUS, 2);

    // Bottom axis (utility = 0 -> clamped 1.0) sits directly below center at 0.1 * max radius
    expect(points[3]!.x).toBeCloseTo(RADAR_CENTER_X, 2);
    expect(points[3]!.y).toBeCloseTo(RADAR_CENTER_Y + RADAR_MAX_RADIUS * 0.1, 2);
  });

  it('renders native SVG markup with expected polygon points, labels, and zero emoji', () => {
    const attrs: PlayerAttributes = {
      aim: 0,
      sense: 10,
      clutch: 55,
      utility: 100,
      comms: 64,
      mentality: 82,
    };

    const html = renderToStaticMarkup(<RadarChart attributes={attrs} />);
    expect(html).toContain('<svg');
    expect(html).toContain('role="img"');
    expect(html).toContain('data-testid="radar-data-polygon"');
    expect(html).not.toContain('NaN');
    expect(EMOJI_PATTERN.test(html)).toBe(false);

    // Rendered display texts for 0, 10, 55, 100
    expect(html).toContain('1.0');
    expect(html).toContain('5.5');
    expect(html).toContain('10.0');
    expect(html).toContain('6.4');
    expect(html).toContain('8.2');

    // Verify rendered SVG polygon attribute parses into 6 valid vertices
    const match = html.match(/data-testid="radar-data-polygon"[^>]*points="([^"]+)"/);
    expect(match).not.toBeNull();
    const parsed = parsePolygonPoints(match![1]!);
    expect(parsed).toHaveLength(6);
    for (const pt of parsed) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  });
});
