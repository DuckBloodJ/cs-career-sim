import { describe, expect, it } from 'vitest';
import { createRng, weightedPick } from '../prng';

describe('createRng', () => {
  it('replays the exact sequence for identical seeds and diverges across seeds', () => {
    const rngA = createRng(202511);
    const rngB = createRng(202511);
    const rngC = createRng(202512);

    const seqA = Array.from({ length: 50 }, () => rngA());
    const seqB = Array.from({ length: 50 }, () => rngB());
    const seqC = Array.from({ length: 50 }, () => rngC());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it('produces uniform values strictly within [0, 1) over 10,000 samples', () => {
    const rng = createRng(42);
    const n = 10_000;
    let sum = 0;
    let sumSq = 0;

    for (let i = 0; i < n; i += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      sum += value;
      sumSq += value * value;
    }

    const mean = sum / n;
    const variance = sumSq / n - mean * mean;

    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
    expect(variance).toBeGreaterThan(0.075);
    expect(variance).toBeLessThan(0.092);
  });
});

describe('weightedPick', () => {
  it('converges to expected weight proportions and never picks zero-weight items', () => {
    const rng = createRng(1337);
    const candidates = [
      { item: 'common', weight: 70 },
      { item: 'rare', weight: 25 },
      { item: 'mythic', weight: 5 },
      { item: 'impossible', weight: 0 },
    ] as const;

    const counts: Record<string, number> = {
      common: 0,
      rare: 0,
      mythic: 0,
      impossible: 0,
    };

    const trials = 10_000;
    for (let i = 0; i < trials; i += 1) {
      const picked = weightedPick(candidates, rng);
      counts[picked] = (counts[picked] ?? 0) + 1;
    }

    expect(counts.impossible).toBe(0);
    expect(counts.common! / trials).toBeCloseTo(0.7, 1);
    expect(counts.rare! / trials).toBeCloseTo(0.25, 1);
    expect(counts.mythic! / trials).toBeCloseTo(0.05, 1);
  });

  it('handles single candidate and boundary rng values without returning trailing zero-weight items', () => {
    expect(weightedPick([{ item: 'only', weight: 1 }], () => 0.5)).toBe('only');
    expect(
      weightedPick(
        [
          { item: 'zero-head', weight: 0 },
          { item: 'valid', weight: 1 },
          { item: 'zero-tail', weight: 0 },
        ],
        () => 0,
      ),
    ).toBe('valid');
    expect(
      weightedPick(
        [
          { item: 'valid', weight: 1 },
          { item: 'zero-tail', weight: 0 },
        ],
        () => 1,
      ),
    ).toBe('valid');
  });

  it('throws on empty input, all-zero weights, or invalid weights', () => {
    const rng = createRng(7);
    expect(() => weightedPick([], rng)).toThrow(/at least one candidate/i);
    expect(() =>
      weightedPick(
        [
          { item: 'a', weight: 0 },
          { item: 'b', weight: 0 },
        ],
        rng,
      ),
    ).toThrow(/positive total weight/i);
    expect(() => weightedPick([{ item: 'bad', weight: -1 }], rng)).toThrow(/invalid weight/i);
    expect(() => weightedPick([{ item: 'nan', weight: Number.NaN }], rng)).toThrow(
      /invalid weight/i,
    );
  });
});
