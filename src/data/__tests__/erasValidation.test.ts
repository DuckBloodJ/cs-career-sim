import { describe, expect, it } from 'vitest';
import { ERAS, ERAS_BY_YEAR, ERA_END_YEAR, ERA_START_YEAR, getEraByYear } from '../eras';
import { TEAMS } from '../index';
import type { Period, Region, TeamSnapshot, TournamentFormat } from '../../types';

const EMOJI_PATTERN = /\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F1E6}-\u{1F1FF}]/u;
const PERIOD_RANK: Record<Period, number> = { early: 0, mid: 1, late: 2 };
const VALID_TOURNAMENT_FORMATS = new Set<TournamentFormat>([
  'swiss',
  'gsl_groups',
  'double_elim',
  'single_elim',
  'round_robin',
  'play_in_gsl',
]);
const ALL_REGIONS: readonly Region[] = ['EU', 'CIS', 'APAC', 'AM'];

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) collectStrings(entry, out);
  }
  return out;
}

function getTeamSnapshotForYear(teamId: string, year: number): TeamSnapshot | undefined {
  const team = TEAMS.find((t) => t.id === teamId);
  return team?.snapshots.find((s) => s.years[0] <= year && year <= s.years[1]);
}

describe('eras 2014-2027 continuity, era rules, and map pools', () => {
  it('covers 2014..2027 contiguously with exact inviteRule, gameVersion, eraEvents, and 7 unique maps', () => {
    expect(ERA_START_YEAR).toBe(2014);
    expect(ERA_END_YEAR).toBe(2027);
    expect(ERAS).toHaveLength(14);
    expect(ERAS_BY_YEAR.size).toBe(14);
    expect(getEraByYear(2013)).toBeUndefined();
    expect(getEraByYear(2028)).toBeUndefined();

    for (let year = 2014; year <= 2027; year += 1) {
      const era = getEraByYear(year);
      expect(era, `Missing era config for ${year}`).toBeDefined();
      expect(era!.year).toBe(year);

      const expectedInviteRule = year <= 2019 ? 'OPEN' : year <= 2024 ? 'PARTNER' : 'VRS';
      expect(era!.inviteRule).toBe(expectedInviteRule);

      const expectedVersion = year <= 2023 ? 'CSGO' : 'CS2';
      expect(era!.gameVersion).toBe(expectedVersion);

      expect(era!.activeMapPool).toHaveLength(7);
      expect(new Set(era!.activeMapPool).size).toBe(7);
      for (const map of era!.activeMapPool) {
        expect(map.length).toBeGreaterThan(0);
      }
    }

    expect(getEraByYear(2023)!.eraEvents).toContain('cs2_release_2023');
  });

  it('contains zero Unicode Emoji and globally unique tournament IDs across all 14 years', () => {
    const offending = collectStrings(ERAS).filter((text) => EMOJI_PATTERN.test(text));
    expect(offending).toEqual([]);

    const seenIds = new Set<string>();
    const duplicates: string[] = [];
    for (const era of ERAS) {
      for (const item of era.schedule) {
        if (seenIds.has(item.id)) duplicates.push(item.id);
        seenIds.add(item.id);
      }
    }
    expect(duplicates).toEqual([]);
  });
});

describe('schedule ordering, Major BO5 transition, and LOD-3 constraints', () => {
  it('keeps each year schedule monotonically ordered by (month, period)', () => {
    for (const era of ERAS) {
      expect(era.schedule.length).toBeGreaterThanOrEqual(8);

      let prevKey = -1;
      for (const item of era.schedule) {
        expect(Number.isInteger(item.month)).toBe(true);
        expect(item.month).toBeGreaterThanOrEqual(1);
        expect(item.month).toBeLessThanOrEqual(12);
        expect(PERIOD_RANK[item.period]).toBeDefined();

        const key = item.month * 3 + PERIOD_RANK[item.period];
        expect(
          key,
          `Schedule out of order in ${era.year} at ${item.id} (${item.month}/${item.period})`,
        ).toBeGreaterThan(prevKey);
        prevKey = key;
      }
    }
  });

  it('enforces BO5 for all Majors from Nov 2025 (Budapest Major) onward and BO3 before that', () => {
    let sawBudapestMajor = false;
    let postBudapestMajorCount = 0;
    let preBudapestMajorCount = 0;

    for (const era of ERAS) {
      for (const item of era.schedule) {
        if (item.tier !== 'MAJOR') continue;

        const isFromBudapestOnward = era.year > 2025 || (era.year === 2025 && item.month >= 11);
        if (item.id === 'budapest_major_2025') {
          sawBudapestMajor = true;
          expect(era.year).toBe(2025);
          expect(item.month).toBe(11);
        }

        if (isFromBudapestOnward) {
          expect(item.finalFormat, `${item.id} must be BO5`).toBe('BO5');
          postBudapestMajorCount += 1;
        } else {
          expect(item.finalFormat, `${item.id} must be BO3`).toBe('BO3');
          preBudapestMajorCount += 1;
        }
      }
    }

    expect(sawBudapestMajor).toBe(true);
    expect(preBudapestMajorCount).toBeGreaterThanOrEqual(20);
    expect(postBudapestMajorCount).toBeGreaterThanOrEqual(5);
  });

  it('restricts lodLevel === 3 strictly to Major, Katowice, and Cologne events and covers all 3 LODs yearly', () => {
    const PRESTIGE_LAN_PATTERN = /卡托维兹|科隆/;

    for (const era of ERAS) {
      const lods = new Set(era.schedule.map((item) => item.lodLevel));
      expect(lods, `Missing LOD tier in ${era.year}`).toEqual(new Set([1, 2, 3]));

      const majors = era.schedule.filter((item) => item.tier === 'MAJOR');
      if (era.year === 2020) {
        expect(majors).toHaveLength(0);
      } else {
        expect(majors.length).toBeGreaterThanOrEqual(1);
      }

      for (const item of era.schedule) {
        expect(item.stages.length).toBeGreaterThan(0);
        if (item.format !== undefined) {
          expect(
            VALID_TOURNAMENT_FORMATS.has(item.format),
            `Invalid format "${item.format}" on ${era.year} ${item.id}`,
          ).toBe(true);
        }

        if (item.lodLevel === 3) {
          const isAllowed = item.tier === 'MAJOR' || PRESTIGE_LAN_PATTERN.test(item.name);
          expect(isAllowed, `Disallowed LOD-3 event: ${era.year} ${item.id} (${item.name})`).toBe(
            true,
          );
          expect(item.stages[item.stages.length - 1]).toBe('Final');
        }
        if (item.tier === 'MAJOR') {
          expect(item.lodLevel).toBe(3);
        }
      }
    }
  });
});

describe('cross-table referential integrity with teams.json', () => {
  it('verifies every participant, finalist, and winner has a valid team snapshot covering that year', () => {
    const teamById = new Map(TEAMS.map((t) => [t.id, t]));

    for (const team of TEAMS) {
      const sorted = [...team.snapshots].sort((a, b) => a.years[0] - b.years[0]);
      for (let i = 1; i < sorted.length; i += 1) {
        expect(
          sorted[i]!.years[0],
          `Overlapping snapshots on team ${team.id}`,
        ).toBeGreaterThan(sorted[i - 1]!.years[1]);
      }
    }

    for (const era of ERAS) {
      for (const item of era.schedule) {
        expect(item.participants.length).toBeGreaterThanOrEqual(4);
        expect(new Set(item.participants).size).toBe(item.participants.length);

        expect(item.realFinalists).toHaveLength(2);
        expect(item.realFinalists[0]).not.toBe(item.realFinalists[1]);
        expect(item.realFinalists).toContain(item.realWinner);

        for (const finalist of item.realFinalists) {
          expect(
            item.participants,
            `Finalist ${finalist} missing from participants in ${era.year} ${item.id}`,
          ).toContain(finalist);
        }

        for (const teamId of item.participants) {
          expect(teamById.has(teamId), `Unknown teamId "${teamId}" in ${era.year} ${item.id}`).toBe(
            true,
          );
          const snap = getTeamSnapshotForYear(teamId, era.year);
          expect(
            snap,
            `Team "${teamId}" has no snapshot covering ${era.year} for ${item.id}`,
          ).toBeDefined();
        }
      }
    }
  });
});

describe('regional playability and anti-deadlock coverage', () => {
  it('guarantees every region (including APAC) has regional T2 and qualifier paths in every year', () => {
    for (const era of ERAS) {
      for (const region of ALL_REGIONS) {
        const activeRegionalTeams = TEAMS.filter(
          (team) =>
            team.region === region &&
            team.snapshots.some((s) => s.years[0] <= era.year && era.year <= s.years[1]),
        );
        expect(
          activeRegionalTeams.length,
          `Too few active ${region} teams in ${era.year}`,
        ).toBeGreaterThanOrEqual(4);

        const regionalT2 = era.schedule.filter(
          (item) => item.tier === 'T2' && item.regionScope === region && item.hasQualifier,
        );
        expect(
          regionalT2.length,
          `Missing regional T2 with qualifier for ${region} in ${era.year}`,
        ).toBeGreaterThanOrEqual(1);

        const qualifierRoutes = era.schedule.filter(
          (item) =>
            item.hasQualifier &&
            (item.regionScope === region ||
              (item.regionScope === 'GLOBAL' && item.crossRegionInvite)),
        );
        expect(
          qualifierRoutes.length,
          `No qualifier pathway for ${region} in ${era.year}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
