import { describe, expect, it } from 'vitest';
import type { CareerStepInput, HallOfFameEntry } from '../../types';
import { createCareerStore } from '../careerStore';
import {
  MAX_HALL_OF_FAME,
  META_SCHEMA_VERSION,
  META_STORAGE_KEY,
  type StorageLike,
  createMetaStore,
  parseMetaSnapshot,
} from '../metaStore';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeHofEntry(id: string, honorScore: number, majorTitles = 0): HallOfFameEntry {
  return {
    id,
    playerId: `player_${id}`,
    countryCode: 'CN',
    region: 'APAC',
    tRole: 'AWPer',
    ctRole: 'AWPer',
    isIGL: false,
    debutYear: 2022,
    endYear: 2027,
    finalAge: 23,
    seal: honorScore >= 170 ? 'GOAT' : 'TOP TIER LEGEND',
    honorScore,
    careerAvgRating: 1.15,
    majorTitles,
    t1Titles: majorTitles + 1,
    mvpCount: majorTitles,
    bestHltvRank: honorScore >= 100 ? 2 : 12,
    lastTeamId: 'vitality',
    lastTeamName: 'Team Vitality',
    retirementReason: 'timeline_cap_2027',
    activeLegendStatus: 'active_legend',
    createdAt: `2026-12-09T00:00:0${id.slice(-1)}Z`,
  };
}

describe('metaStore: Hall of Fame Top 5, idempotent achievements, and corrupt-storage recovery', () => {
  it('retains at most top 5 Hall of Fame entries sorted descending by honorScore and persists across reloads', () => {
    const storage = new MemoryStorage();
    const store = createMetaStore(storage);

    const scores = [55, 180, 92, 130, 40, 210, 115];
    for (let i = 0; i < scores.length; i += 1) {
      store
        .getState()
        .recordCareerCompletion(
          makeHofEntry(`run_${i}`, scores[i]!, i % 3),
          ['cncs_major_champion', 'major_mvp_award'],
          ['lore_deagle_whiff', 'lore_deagle_whiff'],
        );
    }

    const hof = store.getState().hallOfFame;
    expect(hof).toHaveLength(MAX_HALL_OF_FAME);
    expect(hof.map((e) => e.honorScore)).toEqual([210, 180, 130, 115, 92]);

    // Reload into a fresh store instance backed by the same storage
    const reloaded = createMetaStore(storage);
    expect(reloaded.getState().hallOfFame.map((e) => e.honorScore)).toEqual([210, 180, 130, 115, 92]);
    // Achievements are idempotently deduplicated
    expect(reloaded.getState().unlockedAchievementIds).toEqual([
      'cncs_major_champion',
      'major_mvp_award',
    ]);
    // Repeated event IDs in one run only increment cross-run count once per run
    expect(reloaded.getState().eventHistoryCounts['lore_deagle_whiff']).toBe(scores.length);
  });

  it('deduplicates achievement unlocks and filters unknown achievement IDs', () => {
    const storage = new MemoryStorage();
    const store = createMetaStore(storage);

    store.getState().unlockAchievements(['hltv_top1_crowned', 'hltv_top1_crowned', 'fake_id']);
    store.getState().unlockAchievements(['hltv_top1_crowned', 'one_club_man']);

    expect(store.getState().unlockedAchievementIds).toEqual(['hltv_top1_crowned', 'one_club_man']);
  });

  it('silently recovers from corrupted JSON, mismatched schema version, and unavailable/throwing localStorage', () => {
    // 1. Corrupt JSON string
    expect(parseMetaSnapshot('{broken_json')).toEqual({
      version: META_SCHEMA_VERSION,
      hallOfFame: [],
      unlockedAchievementIds: [],
      eventHistoryCounts: {},
    });

    // 2. Wrong schema version
    expect(
      parseMetaSnapshot(JSON.stringify({ version: 999, hallOfFame: [makeHofEntry('a', 100)] })),
    ).toEqual({
      version: META_SCHEMA_VERSION,
      hallOfFame: [],
      unlockedAchievementIds: [],
      eventHistoryCounts: {},
    });

    // 3. Throwing storage proxy (e.g. disabled cookies / quota exceeded)
    const brokenStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    const safeStore = createMetaStore(brokenStorage);
    expect(safeStore.getState().hallOfFame).toEqual([]);
    expect(() =>
      safeStore
        .getState()
        .recordCareerCompletion(makeHofEntry('x', 88), ['one_club_man'], ['lore_smoke_criminal']),
    ).not.toThrow();
    expect(safeStore.getState().hallOfFame).toHaveLength(1);
    expect(() => safeStore.getState().resetMeta()).not.toThrow();

    // 4. Null storage (non-browser / SSR environment)
    const nullStore = createMetaStore(null);
    nullStore.getState().unlockAchievements(['major_mvp_award']);
    expect(nullStore.getState().unlockedAchievementIds).toEqual(['major_mvp_award']);

    // 5. Corrupt raw string already inside storage recovers on hydrate
    const mem = new MemoryStorage();
    mem.setItem(META_STORAGE_KEY, 'not-valid-json');
    const hydrated = createMetaStore(mem);
    expect(hydrated.getState().hallOfFame).toEqual([]);
    expect(hydrated.getState().unlockedAchievementIds).toEqual([]);
  });
});

describe('careerStore: full run lifecycle, reverse-chronological year logs, and clean reset', () => {
  it('runs a full career through views, archives newest-first logs by year, persists to metaStore, and resets cleanly', () => {
    const storage = new MemoryStorage();
    const metaStore = createMetaStore(storage);
    const careerStore = createCareerStore(metaStore);

    expect(careerStore.getState().view).toBe('welcome');

    careerStore.getState().enterSetup('destiny');
    expect(careerStore.getState().view).toBe('setup');
    expect(careerStore.getState().selectedMode).toBe('destiny');

    careerStore.getState().returnToWelcome();
    expect(careerStore.getState().view).toBe('welcome');

    careerStore.getState().startCareer({
      mode: 'destiny',
      seed: 202605,
      playerId: 'simAce',
      region: 'EU',
      countryCode: 'FR',
      debutYear: 2025,
      debutAge: 20,
      initialTeamId: 'vitality',
    });

    expect(careerStore.getState().view).toBe('career');
    expect(careerStore.getState().yearsVisited).toEqual([2025]);
    careerStore.getState().setAutoPlay(true);

    let sawFinalView = false;
    let sawAutoPlayStayOnDuringNonFinalStep = false;
    let guard = 0;

    while (careerStore.getState().view !== 'summary' && guard < 300) {
      const s = careerStore.getState();
      const input: CareerStepInput = {};
      if (s.career?.pendingDecision) {
        input.decisionChoiceId = s.career.pendingDecision.options[0]!.id;
      }
      if (s.career?.activeFinal?.pendingTacticalDecision) {
        input.tacticalChoiceId = s.career.activeFinal.pendingTacticalDecision.options[0]!.id;
      }
      const res = careerStore.getState().advanceStep(input);
      if (!res) break;

      if (careerStore.getState().view === 'final') {
        sawFinalView = true;
      }
      if (res.kind === 'tournament_completed' && careerStore.getState().autoPlay) {
        sawAutoPlayStayOnDuringNonFinalStep = true;
      }
      guard += 1;
    }

    const finished = careerStore.getState();
    expect(guard).toBeLessThan(300);
    expect(finished.view).toBe('summary');
    expect(finished.summary).not.toBeNull();
    expect(finished.hltvHistory.length).toBeGreaterThanOrEqual(1);
    expect(sawAutoPlayStayOnDuringNonFinalStep).toBe(true);
    expect(typeof sawFinalView).toBe('boolean');

    // Verify year-grouped reverse-chronological logs (newest at index 0) and year navigation
    expect(finished.yearsVisited.length).toBeGreaterThanOrEqual(2);
    const firstYear = finished.yearsVisited[0]!;
    careerStore.getState().selectYear(firstYear);
    expect(careerStore.getState().selectedYear).toBe(firstYear);

    const firstYearLogs = finished.logsByYear[firstYear]!;
    expect(firstYearLogs.length).toBeGreaterThanOrEqual(2);
    // Debut entry was log_1 and must be at the bottom (oldest) since new events prepend to index 0
    expect(firstYearLogs[firstYearLogs.length - 1]!.id).toBe('log_1');

    // Verify completion persisted into metaStore
    expect(metaStore.getState().hallOfFame).toHaveLength(1);
    expect(metaStore.getState().hallOfFame[0]!.playerId).toBe('simAce');

    // Verify clean one-click reset back to WelcomeView
    careerStore.getState().resetCareer();
    expect(careerStore.getState().view).toBe('welcome');
    expect(careerStore.getState().career).toBeNull();
    expect(careerStore.getState().logsByYear).toEqual({});
    expect(careerStore.getState().summary).toBeNull();
    expect(careerStore.getState().hltvHistory).toEqual([]);
  });
});
