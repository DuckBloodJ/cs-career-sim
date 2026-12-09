export type Rng = () => number;

export interface WeightedItem<T> {
  item: T;
  weight: number;
}

export interface StatefulRng {
  next: Rng;
  getState: () => number;
}

/**
 * Mulberry32 deterministic PRNG yielding floats in [0, 1).
 * Exposes current uint32 state so engine snapshots remain JSON-serializable.
 */
export function createStatefulRng(seed: number): StatefulRng {
  let state = seed >>> 0;
  const next: Rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    getState: () => state,
  };
}

export function createRng(seed: number): Rng {
  return createStatefulRng(seed).next;
}

export function weightedPick<T>(items: readonly WeightedItem<T>[], rng: Rng): T {
  if (items.length === 0) {
    throw new Error('weightedPick requires at least one candidate');
  }

  let totalWeight = 0;
  let lastPositive: T | undefined;
  let hasPositive = false;

  for (const entry of items) {
    if (!Number.isFinite(entry.weight) || entry.weight < 0) {
      throw new Error(`Invalid weight: ${String(entry.weight)}`);
    }
    if (entry.weight > 0) {
      totalWeight += entry.weight;
      lastPositive = entry.item;
      hasPositive = true;
    }
  }

  if (!hasPositive || totalWeight <= 0) {
    throw new Error('weightedPick requires positive total weight');
  }

  const target = rng() * totalWeight;
  let cumulative = 0;

  for (const entry of items) {
    if (entry.weight === 0) continue;
    cumulative += entry.weight;
    if (target < cumulative) {
      return entry.item;
    }
  }

  // Fallback for IEEE-754 boundary rounding without ever returning a zero-weight item.
  return lastPositive as T;
}
