import { create } from 'zustand';
import { ACHIEVEMENTS } from '../data';
import type { HallOfFameEntry, LocalMetaSnapshot } from '../types';

export const META_STORAGE_KEY = 'cs_career_sim_meta_v1';
export const META_SCHEMA_VERSION = 1;
export const MAX_HALL_OF_FAME = 5;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const VALID_ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((ach) => ach.id));

function createEmptyMetaSnapshot(): LocalMetaSnapshot {
  return {
    version: META_SCHEMA_VERSION,
    hallOfFame: [],
    unlockedAchievementIds: [],
    eventHistoryCounts: {},
  };
}

function getBrowserLocalStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment (e.g. sandboxed iframe or privacy mode).
  }
  return null;
}

function isValidHallOfFameEntry(value: unknown): value is HallOfFameEntry {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    typeof v.playerId === 'string' &&
    typeof v.countryCode === 'string' &&
    typeof v.region === 'string' &&
    typeof v.tRole === 'string' &&
    typeof v.ctRole === 'string' &&
    typeof v.isIGL === 'boolean' &&
    typeof v.debutYear === 'number' &&
    Number.isFinite(v.debutYear) &&
    typeof v.endYear === 'number' &&
    Number.isFinite(v.endYear) &&
    typeof v.finalAge === 'number' &&
    Number.isFinite(v.finalAge) &&
    typeof v.seal === 'string' &&
    typeof v.honorScore === 'number' &&
    Number.isFinite(v.honorScore) &&
    typeof v.careerAvgRating === 'number' &&
    Number.isFinite(v.careerAvgRating) &&
    typeof v.majorTitles === 'number' &&
    typeof v.t1Titles === 'number' &&
    typeof v.mvpCount === 'number' &&
    (v.bestHltvRank === null || (typeof v.bestHltvRank === 'number' && Number.isFinite(v.bestHltvRank))) &&
    typeof v.lastTeamId === 'string' &&
    typeof v.lastTeamName === 'string' &&
    typeof v.createdAt === 'string'
  );
}

export function sortAndCapHallOfFame(entries: readonly HallOfFameEntry[]): HallOfFameEntry[] {
  const byId = new Map<string, HallOfFameEntry>();
  for (const entry of entries) {
    byId.set(entry.id, entry);
  }
  return [...byId.values()]
    .sort((a, b) => {
      if (b.honorScore !== a.honorScore) return b.honorScore - a.honorScore;
      if (b.majorTitles !== a.majorTitles) return b.majorTitles - a.majorTitles;
      if (b.careerAvgRating !== a.careerAvgRating) return b.careerAvgRating - a.careerAvgRating;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, MAX_HALL_OF_FAME);
}

/**
 * Safely parses persisted JSON with schema version check and corrupt-data fallback.
 */
export function parseMetaSnapshot(raw: string | null): LocalMetaSnapshot {
  if (!raw) return createEmptyMetaSnapshot();

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyMetaSnapshot();
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== META_SCHEMA_VERSION) {
      return createEmptyMetaSnapshot();
    }

    const rawHof = Array.isArray(obj.hallOfFame) ? obj.hallOfFame : [];
    const hallOfFame = sortAndCapHallOfFame(rawHof.filter(isValidHallOfFameEntry));

    const rawAch = Array.isArray(obj.unlockedAchievementIds) ? obj.unlockedAchievementIds : [];
    const unlockedAchievementIds = [
      ...new Set(
        rawAch.filter(
          (id): id is string => typeof id === 'string' && VALID_ACHIEVEMENT_IDS.has(id),
        ),
      ),
    ];

    const eventHistoryCounts: Record<string, number> = {};
    if (obj.eventHistoryCounts && typeof obj.eventHistoryCounts === 'object') {
      for (const [key, val] of Object.entries(obj.eventHistoryCounts as Record<string, unknown>)) {
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          eventHistoryCounts[key] = Math.floor(val);
        }
      }
    }

    return {
      version: META_SCHEMA_VERSION,
      hallOfFame,
      unlockedAchievementIds,
      eventHistoryCounts,
    };
  } catch {
    return createEmptyMetaSnapshot();
  }
}

function readSnapshotFromStorage(storage: StorageLike | null): LocalMetaSnapshot {
  if (!storage) return createEmptyMetaSnapshot();
  try {
    return parseMetaSnapshot(storage.getItem(META_STORAGE_KEY));
  } catch {
    return createEmptyMetaSnapshot();
  }
}

function writeSnapshotToStorage(storage: StorageLike | null, snapshot: LocalMetaSnapshot): void {
  if (!storage) return;
  try {
    storage.setItem(META_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Silently ignore quota or restricted-storage failures so gameplay never breaks.
  }
}

export interface MetaStoreState extends LocalMetaSnapshot {
  hydrate: () => void;
  recordCareerCompletion: (
    entry: HallOfFameEntry,
    achievementIds: readonly string[],
    triggeredEventIds: readonly string[],
  ) => void;
  unlockAchievements: (ids: readonly string[]) => void;
  recordTriggeredEvents: (eventIds: readonly string[]) => void;
  resetMeta: () => void;
}

export function createMetaStore(storageOverride?: StorageLike | null) {
  const resolveStorage = (): StorageLike | null =>
    storageOverride === undefined ? getBrowserLocalStorage() : storageOverride;

  const initial = readSnapshotFromStorage(resolveStorage());

  return create<MetaStoreState>((set, get) => ({
    ...initial,

    hydrate: () => {
      const next = readSnapshotFromStorage(resolveStorage());
      set(next);
    },

    recordCareerCompletion: (entry, achievementIds, triggeredEventIds) => {
      const current = get();
      const hallOfFame = sortAndCapHallOfFame([...current.hallOfFame, entry]);

      const unlockedSet = new Set(current.unlockedAchievementIds);
      for (const id of achievementIds) {
        if (VALID_ACHIEVEMENT_IDS.has(id)) {
          unlockedSet.add(id);
        }
      }
      const unlockedAchievementIds = [...unlockedSet];

      const eventHistoryCounts: Record<string, number> = { ...current.eventHistoryCounts };
      for (const eventId of new Set(triggeredEventIds)) {
        if (eventId.length > 0) {
          eventHistoryCounts[eventId] = (eventHistoryCounts[eventId] ?? 0) + 1;
        }
      }

      const snapshot: LocalMetaSnapshot = {
        version: META_SCHEMA_VERSION,
        hallOfFame,
        unlockedAchievementIds,
        eventHistoryCounts,
      };
      set(snapshot);
      writeSnapshotToStorage(resolveStorage(), snapshot);
    },

    unlockAchievements: (ids) => {
      const current = get();
      const unlockedSet = new Set(current.unlockedAchievementIds);
      let changed = false;
      for (const id of ids) {
        if (VALID_ACHIEVEMENT_IDS.has(id) && !unlockedSet.has(id)) {
          unlockedSet.add(id);
          changed = true;
        }
      }
      if (!changed) return;

      const snapshot: LocalMetaSnapshot = {
        version: META_SCHEMA_VERSION,
        hallOfFame: current.hallOfFame,
        unlockedAchievementIds: [...unlockedSet],
        eventHistoryCounts: current.eventHistoryCounts,
      };
      set(snapshot);
      writeSnapshotToStorage(resolveStorage(), snapshot);
    },

    recordTriggeredEvents: (eventIds) => {
      const uniqueIds = [...new Set(eventIds)].filter((id) => id.length > 0);
      if (uniqueIds.length === 0) return;

      const current = get();
      const eventHistoryCounts: Record<string, number> = { ...current.eventHistoryCounts };
      for (const id of uniqueIds) {
        eventHistoryCounts[id] = (eventHistoryCounts[id] ?? 0) + 1;
      }

      const snapshot: LocalMetaSnapshot = {
        version: META_SCHEMA_VERSION,
        hallOfFame: current.hallOfFame,
        unlockedAchievementIds: current.unlockedAchievementIds,
        eventHistoryCounts,
      };
      set(snapshot);
      writeSnapshotToStorage(resolveStorage(), snapshot);
    },

    resetMeta: () => {
      const empty = createEmptyMetaSnapshot();
      set(empty);
      const storage = resolveStorage();
      if (storage) {
        try {
          storage.removeItem(META_STORAGE_KEY);
        } catch {
          // Ignore storage removal errors.
        }
      }
    },
  }));
}

export type MetaStore = ReturnType<typeof createMetaStore>;

export const useMetaStore = createMetaStore();
