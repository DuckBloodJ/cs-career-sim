import { describe, expect, it } from 'vitest';
import { formatMonteCarloMarkdown, runMonteCarloSimulation } from '../../../scripts/monte-carlo';

describe('monte-carlo balance runner', () => {
  it('runs deterministically with zero errors and emits complete structured metrics + markdown summary', () => {
    const runA = runMonteCarloSimulation({
      runs: 24,
      seed: 20260501,
      outDir: 'reports',
      writeFiles: false,
    });
    const runB = runMonteCarloSimulation({
      runs: 24,
      seed: 20260501,
      outDir: 'reports',
      writeFiles: false,
    });

    expect(runA.meta.errorsCount).toBe(0);
    expect(runA.meta.runs).toBe(24);
    expect(runA.meta.modes).toEqual({ steer: 12, destiny: 12 });
    expect(Object.keys(runA.meta.debutYears)).toHaveLength(12);
    expect(Object.values(runA.meta.debutYears).every((count) => count === 2)).toBe(true);
    expect(runA.ratings).toEqual(runB.ratings);
    expect(runA.hltv).toEqual(runB.hltv);
    expect(runA.achievements).toEqual(runB.achievements);
    expect(runA.checks.length).toBeGreaterThanOrEqual(10);

    // Orthogonal stratification: first 12 runs cover all 12 debut years in steer mode (not just even years)
    const steerOnlyBlock = runMonteCarloSimulation({
      runs: 12,
      seed: 20260501,
      outDir: 'reports',
      writeFiles: false,
    });
    expect(steerOnlyBlock.meta.modes).toEqual({ steer: 12, destiny: 0 });
    expect(Object.keys(steerOnlyBlock.meta.debutYears)).toHaveLength(12);

    const md = formatMonteCarloMarkdown(runA);
    expect(md).toContain('# CS 职业生涯模拟器 Monte Carlo 数值校准报告');
    expect(md).toContain('## 7. 全成就达成率审计');
    expect(md).toContain('单局峰值');
    expect(runA.events.items.every((ev) => ev.maxTriggersPerCareer >= 0)).toBe(true);
    expect(runA.events.items.some((ev) => ev.maxTriggersPerCareer > 0)).toBe(true);
  });
});
