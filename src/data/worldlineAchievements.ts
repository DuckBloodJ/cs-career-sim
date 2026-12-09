import type { AchievementConfig } from '../types';
import achievementsJson from './achievements.json';

const ALL_ACHIEVEMENTS: readonly AchievementConfig[] = achievementsJson as AchievementConfig[];

export const WORLDLINE_ACHIEVEMENTS: readonly AchievementConfig[] = ALL_ACHIEVEMENTS.filter(
  (ach) => ach.scope === 'worldline',
);

export const WORLDLINE_ACHIEVEMENT_IDS: readonly string[] = WORLDLINE_ACHIEVEMENTS.map(
  (ach) => ach.id,
);

export const WORLDLINE_ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementConfig> = new Map(
  WORLDLINE_ACHIEVEMENTS.map((ach) => [ach.id, ach]),
);

/**
 * Computes the theoretical maximum number of `worldline` achievements unlockable in a single run:
 * all ungrouped worldline achievements + 1 per distinct worldline `exclusiveGroup`.
 */
export function computeMaxWorldlineAchievementsPerRun(
  achievements: readonly AchievementConfig[] = ALL_ACHIEVEMENTS,
): number {
  let ungrouped = 0;
  const groups = new Set<string>();
  for (const ach of achievements) {
    if (ach.scope !== 'worldline') continue;
    if (ach.exclusiveGroup) {
      groups.add(ach.exclusiveGroup);
    } else {
      ungrouped += 1;
    }
  }
  return ungrouped + groups.size;
}

/**
 * Final locked threshold for Phase 10 derived from `src/data/achievements.json`:
 * 12 total `worldline` achievements = 10 ungrouped + 2 mutually exclusive in `loyalty_group`
 * (`one_club_man` vs `global_mercenary`) => theoretical maximum of 11 simultaneous achievements.
 */
export const MAX_ACHIEVEMENTS_PER_RUN = 11;

/** Hard cap on raw array length before deduplication to prevent CPU abuse on oversized payloads. */
export const MAX_RAW_ACHIEVEMENT_INPUT = 64;

export interface WorldlineValidationSuccess {
  ok: true;
  ids: string[];
}

export interface WorldlineValidationFailure {
  ok: false;
  code: 'INVALID_PAYLOAD' | 'EXCLUSIVE_GROUP_CONFLICT' | 'TOO_MANY_ACHIEVEMENTS';
  message: string;
  group?: string;
}

export type WorldlineValidationResult = WorldlineValidationSuccess | WorldlineValidationFailure;

/**
 * Validates and sanitizes client-supplied `achievementIds` strictly per DATA_SCHEMA.md §3.3 step 6:
 * 1. Verify input is an array of strings (never accepting counts or objects).
 * 2. Deduplicate IDs so each achievement can increment by at most +1.
 * 3. Filter strictly to whitelisted `scope === 'worldline'` IDs from `src/data/achievements.json`.
 * 4. Reject if two or more whitelisted IDs collide in the same `exclusiveGroup`.
 * 5. Reject if the resulting count exceeds `maxPerRun` (default `MAX_ACHIEVEMENTS_PER_RUN`).
 */
export function validateWorldlineAchievementIds(
  rawIds: unknown,
  maxPerRun: number = MAX_ACHIEVEMENTS_PER_RUN,
): WorldlineValidationResult {
  if (!Array.isArray(rawIds)) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      message: 'achievementIds must be an array of achievement ID strings.',
    };
  }

  if (rawIds.length > MAX_RAW_ACHIEVEMENT_INPUT) {
    return {
      ok: false,
      code: 'TOO_MANY_ACHIEVEMENTS',
      message: `Too many achievement IDs submitted (max raw input ${MAX_RAW_ACHIEVEMENT_INPUT}).`,
    };
  }

  for (const item of rawIds) {
    if (typeof item !== 'string') {
      return {
        ok: false,
        code: 'INVALID_PAYLOAD',
        message: 'Every entry in achievementIds must be a string ID.',
      };
    }
  }

  // Deduplicate and retain only whitelisted `worldline` IDs
  const uniqueIds = [...new Set(rawIds as string[])];
  const whitelisted: string[] = [];
  const seenGroups = new Set<string>();

  for (const id of uniqueIds) {
    const cfg = WORLDLINE_ACHIEVEMENT_BY_ID.get(id);
    if (!cfg) continue;

    if (cfg.exclusiveGroup) {
      if (seenGroups.has(cfg.exclusiveGroup)) {
        return {
          ok: false,
          code: 'EXCLUSIVE_GROUP_CONFLICT',
          message: `Conflicting achievements in exclusiveGroup "${cfg.exclusiveGroup}".`,
          group: cfg.exclusiveGroup,
        };
      }
      seenGroups.add(cfg.exclusiveGroup);
    }

    whitelisted.push(id);
  }

  if (whitelisted.length > maxPerRun) {
    return {
      ok: false,
      code: 'TOO_MANY_ACHIEVEMENTS',
      message: `Exceeded maximum worldline achievements per run (${maxPerRun}).`,
    };
  }

  return { ok: true, ids: whitelisted };
}
