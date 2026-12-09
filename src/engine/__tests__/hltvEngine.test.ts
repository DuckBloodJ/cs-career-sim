import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../../data';
import type {
  AnnualSummaryRecord,
  CareerState,
  HltvAnnualResult,
  TournamentRecord,
} from '../../types';
import {
  calculateAnnualScore,
  enforceExclusiveAchievementGroups,
  evaluateCareerAchievements,
  evaluateCareerSummary,
  evaluateHltvTop20,
} from '../hltvEngine';
import { containsEmoji } from '../narrative';
import { createRng } from '../prng';
import { createCareer } from '../simulator';

function makeTournament(overrides: Partial<TournamentRecord> = {}): TournamentRecord {
  return {
    tournamentId: 'epl_s21_2025',
    tournamentName: 'ESL Pro League S21',
    year: 2025,
    month: 3,
    period: 'mid',
    tier: 'T1',
    lodLevel: 2,
    finalFormat: 'BO3',
    teamId: 'vitality',
    qualifiedViaQualifier: false,
    placement: '1st',
    championId: 'vitality',
    finalists: ['vitality', 'spirit'],
    opponentTeamId: 'spirit',
    stagesPlayed: [],
    playerStats: {
      kills: 48,
      deaths: 26,
      kpr: 0.86,
      surviving: 41.2,
      adr: 90.4,
      multiKills: 23.8,
      kast: 77.6,
      roundSwing: 3.12,
      rating: 1.32,
      formTier: 'S',
      formBranch: 'normal',
      ...overrides.playerStats,
    },
    wonMvp: true,
    wonEvp: false,
    mapRatings: [
      { map: 'Mirage', rating: 1.36 },
      { map: 'Inferno', rating: 1.29 },
    ],
    ...overrides,
  };
}

describe('hltvEngine: AnnualScore, weighted Top 20 roll, and poster data packet', () => {
  it('ranks a dominant Grand Slam season predominantly in #1-#3 with valid 7 personalStats and 6-10 notableStats', () => {
    const baseState = createCareer({
      mode: 'destiny',
      seed: 2025,
      playerId: 'zyPrime',
      realName: 'Mathieu Test',
      region: 'EU',
      countryCode: 'FR',
      debutYear: 2025,
      initialTeamId: 'vitality',
    });

    const grandSlamTournaments: TournamentRecord[] = [
      makeTournament({
        tournamentId: 'iem_katowice_2025',
        tournamentName: 'IEM 卡托维兹 2025',
        tier: 'T1',
        lodLevel: 3,
        placement: '1st',
        wonMvp: true,
        mapRatings: [{ map: 'Inferno', rating: 1.38 }],
      }),
      makeTournament({
        tournamentId: 'epl_s21_2025',
        tournamentName: 'ESL Pro League S21',
        tier: 'T1',
        lodLevel: 2,
        placement: '1st',
        wonMvp: true,
        mapRatings: [{ map: 'Mirage', rating: 1.34 }],
      }),
      makeTournament({
        tournamentId: 'austin_major_2025',
        tournamentName: 'BLAST.tv 奥斯汀 Major 2025',
        tier: 'MAJOR',
        lodLevel: 3,
        placement: '1st',
        wonMvp: true,
        mapRatings: [{ map: 'Nuke', rating: 1.41 }],
      }),
      makeTournament({
        tournamentId: 'iem_cologne_2025',
        tournamentName: 'IEM 科隆 2025',
        tier: 'T1',
        lodLevel: 3,
        placement: '2nd',
        wonMvp: false,
        wonEvp: true,
        mapRatings: [{ map: 'Dust2', rating: 1.25 }],
      }),
      makeTournament({
        tournamentId: 'budapest_major_2025',
        tournamentName: 'StarLadder 布达佩斯 Major 2025',
        tier: 'MAJOR',
        lodLevel: 3,
        finalFormat: 'BO5',
        placement: '1st',
        wonMvp: true,
        mapRatings: [{ map: 'Mirage', rating: 1.35 }],
      }),
    ];

    const state: CareerState = {
      ...baseState,
      tournaments: grandSlamTournaments,
    };

    const summary: AnnualSummaryRecord = {
      year: 2025,
      age: 21,
      teamId: 'vitality',
      gameVersion: 'CS2',
      inviteRule: 'VRS',
      tournamentsPlayed: 5,
      t1TournamentsPlayed: 5,
      avgRating: 1.32,
      avgT1Rating: 1.32,
      titles: 4,
      majorTitles: 2,
      mvpCount: 4,
      evpCount: 1,
    };

    const score = calculateAnnualScore(summary, grandSlamTournaments);
    expect(score.annualScore).toBeGreaterThan(125);
    expect(score.annualScore).toBeCloseTo(
      score.avgT1Rating * 40 +
        score.bigEventWeight * 35 +
        score.majorBonus * 15 +
        score.mvpEvpBonus * 10,
      2,
    );

    const rng = createRng(202501);
    const trials = 500;
    let top3Count = 0;
    let rank1Count = 0;
    let firstPoster = null;

    for (let i = 0; i < trials; i += 1) {
      const res = evaluateHltvTop20(state, summary, rng);
      expect(res.rank).not.toBeNull();
      expect(res.rank!).toBeGreaterThanOrEqual(1);
      expect(res.rank!).toBeLessThanOrEqual(4);
      if (res.rank! <= 3) top3Count += 1;
      if (res.rank === 1) rank1Count += 1;
      if (!firstPoster && res.poster) firstPoster = res.poster;
    }

    expect(top3Count / trials).toBeGreaterThan(0.92);
    expect(rank1Count / trials).toBeGreaterThan(0.45);
    expect(firstPoster).not.toBeNull();

    // Verify full black-gold poster packet per DESIGN.md §4.4
    expect(firstPoster!.personalStats).toHaveLength(7);
    expect(firstPoster!.personalStats.map((s) => s.label)).toEqual([
      'KPR',
      'SURVIVING',
      'ADR',
      'MULTI-KILLS',
      'KAST',
      'ROUND SWING',
      'RATING',
    ]);
    expect(firstPoster!.personalStats[6]!.highlight).toBe(true);
    for (const bar of firstPoster!.personalStats) {
      expect(Number.isFinite(bar.value)).toBe(true);
      expect(Number.isFinite(bar.average)).toBe(true);
      expect(bar.formattedValue.length).toBeGreaterThan(0);
    }

    expect(firstPoster!.notableStats.length).toBeGreaterThanOrEqual(6);
    expect(firstPoster!.notableStats.length).toBeLessThanOrEqual(10);
    for (const notable of firstPoster!.notableStats) {
      expect(notable.label.length).toBeGreaterThan(0);
      expect(notable.rankLabel).toMatch(/^#([1-9]|1[0-9]|20)$/);
    }
    expect(firstPoster!.mvpAwards).toHaveLength(4);
    expect(firstPoster!.evpAwards).toHaveLength(1);
    expect(firstPoster!.notableTeamAchievements.first).toHaveLength(4);
    expect(firstPoster!.notableTeamAchievements.second).toHaveLength(1);
    expect(firstPoster!.teamShortName).toBe('VIT');

    // T2 regional MVPs/EVPs must not leak into HLTV Top 20 poster awards when T1 events exist
    const withT2MvpState: CareerState = {
      ...state,
      tournaments: [
        ...grandSlamTournaments,
        makeTournament({
          tournamentId: 'eu_vrs_challenger_2025',
          tournamentName: '欧洲 VRS 挑战赛 2025',
          tier: 'T2',
          lodLevel: 1,
          placement: '1st',
          wonMvp: true,
          wonEvp: false,
        }),
      ],
    };
    const withT2Res = evaluateHltvTop20(withT2MvpState, summary, createRng(202501));
    expect(withT2Res.poster).not.toBeNull();
    expect(withT2Res.poster!.mvpAwards).not.toContain('欧洲 VRS 挑战赛 2025');
    expect(withT2Res.poster!.notableTeamAchievements.first).not.toContain('欧洲 VRS 挑战赛 2025');
  });

  it('consistently leaves a pure T2 mediocre season unranked', () => {
    const baseState = createCareer({
      mode: 'destiny',
      seed: 1002,
      debutYear: 2025,
      region: 'APAC',
      countryCode: 'CN',
      initialTeamId: 'cn_youth',
    });

    const t2Only: TournamentRecord[] = [
      makeTournament({
        tournamentId: 'apac_vrs_spring_2025',
        tournamentName: '亚太公开赛',
        tier: 'T2',
        lodLevel: 1,
        teamId: 'cn_youth',
        placement: '5th-8th',
        wonMvp: false,
        wonEvp: false,
        playerStats: {
          ...makeTournament().playerStats,
          rating: 0.94,
          adr: 68,
        },
      }),
    ];

    const state: CareerState = { ...baseState, tournaments: t2Only };
    const summary: AnnualSummaryRecord = {
      year: 2025,
      age: 19,
      teamId: 'cn_youth',
      gameVersion: 'CS2',
      inviteRule: 'VRS',
      tournamentsPlayed: 1,
      t1TournamentsPlayed: 0,
      avgRating: 0.94,
      avgT1Rating: 0.94,
      titles: 0,
      majorTitles: 0,
      mvpCount: 0,
      evpCount: 0,
    };

    const rng = createRng(777);
    for (let i = 0; i < 100; i += 1) {
      const res = evaluateHltvTop20(state, summary, rng);
      expect(res.annualScore).toBe(0);
      expect(res.rank).toBeNull();
      expect(res.poster).toBeNull();
    }
  });
});

describe('hltvEngine: worldline achievements, exclusiveGroup mutual exclusion, and career summary', () => {
  it('unlocks worldline achievements (NiKo Cologne 2026, Twistzz coup, CNCS/APAC/BO5 Major) and enforces exclusiveGroups', () => {
    const base = createCareer({
      mode: 'steer',
      seed: 2026,
      playerId: 'dragonKing',
      region: 'APAC',
      countryCode: 'CN',
      isIGL: true,
      debutYear: 2022,
      debutAge: 31,
      initialTeamId: 'tyloo',
    });

    const tournaments: TournamentRecord[] = [
      makeTournament({
        tournamentId: 'iem_cologne_major_2026',
        tournamentName: 'IEM 科隆 Major 2026',
        year: 2026,
        tier: 'MAJOR',
        lodLevel: 3,
        finalFormat: 'BO5',
        teamId: 'falcons',
        placement: '1st',
        wonMvp: true,
        qualifiedViaQualifier: true,
        playerStats: {
          ...makeTournament().playerStats,
          rating: 1.54,
        },
      }),
      makeTournament({
        tournamentId: 'pgl_singapore_major_2026',
        tournamentName: 'PGL 新加坡 Major 2026',
        year: 2026,
        tier: 'MAJOR',
        lodLevel: 3,
        finalFormat: 'BO5',
        teamId: 'tyloo',
        placement: '1st',
        wonMvp: false,
        wonEvp: true,
      }),
    ];

    const hltvResults: HltvAnnualResult[] = [
      { year: 2022, gameVersion: 'CSGO', annualScore: 95, expectedRank: 9, rank: 8, poster: null },
      { year: 2026, gameVersion: 'CS2', annualScore: 132, expectedRank: 1, rank: 1, poster: null },
    ];

    const state: CareerState = {
      ...base,
      status: 'finished',
      currentDate: { year: 2026, month: 12, period: 'late' },
      currentTeamId: 'falcons',
      player: { ...base.player, age: 35 },
      yearsRefusedRetirement: 2,
      // Deliberately trigger BOTH cs_pension_collector AND graceful_retirement in retirement_style group
      retirementReason: 'graceful_retirement',
      worldlineFlags: ['roster_coup_triggered'],
      gapEvents: [
        {
          date: { year: 2025, month: 5, period: 'mid' },
          eventId: 'lore_roster_power_struggle',
          choiceId: 'push_rebuild',
          effectsApplied: { worldlineFlag: 'roster_coup_triggered' },
          context: { teamId: 'liquid', teammate: 'Twistzz', rating: 1.1 },
        },
      ],
      teamHistory: [
        { teamId: 'tyloo', fromYear: 2022, toYear: 2023 },
        { teamId: 'liquid', fromYear: 2024, toYear: 2024 },
        { teamId: 'faze', fromYear: 2025, toYear: 2025 },
        { teamId: 'g2', fromYear: 2025, toYear: 2025 },
        { teamId: 'falcons', fromYear: 2026, toYear: 2026 },
      ],
      tournaments,
    };

    const unlocked = evaluateCareerAchievements(state, hltvResults);
    expect(unlocked).toContain('fix_niko_cologne_2026');
    expect(unlocked).toContain('bench_twistzz_no_mountain');
    expect(unlocked).toContain('cncs_major_champion');
    expect(unlocked).toContain('apac_major_champion');
    expect(unlocked).toContain('hltv_top1_crowned');
    expect(unlocked).toContain('igl_major_mastermind');
    expect(unlocked).toContain('bo5_budapest_champion');
    expect(unlocked).toContain('cs2_era_survivor');
    expect(unlocked).toContain('global_mercenary');
    expect(unlocked).toContain('major_mvp_award');
    expect(unlocked).toContain('life_game_hero');
    expect(unlocked).toContain('language_barrier_cleared');
    expect(unlocked).toContain('dark_horse_qualifier');

    // Exclusive groups must never unlock more than 1 achievement per group
    const groupCounts = new Map<string, number>();
    for (const id of unlocked) {
      const cfg = ACHIEVEMENTS.find((a) => a.id === id);
      if (cfg?.exclusiveGroup) {
        groupCounts.set(cfg.exclusiveGroup, (groupCounts.get(cfg.exclusiveGroup) ?? 0) + 1);
      }
    }
    for (const count of groupCounts.values()) {
      expect(count).toBeLessThanOrEqual(1);
    }
    expect(unlocked.includes('cs_pension_collector') && unlocked.includes('graceful_exit')).toBe(
      false,
    );
    expect(unlocked.includes('one_club_man') && unlocked.includes('global_mercenary')).toBe(false);

    // Direct standalone exclusive-group filter test
    const filtered = enforceExclusiveAchievementGroups([
      'one_club_man',
      'global_mercenary',
      'graceful_exit',
      'cs_pension_collector',
      'retired_abstract_ending',
      'nonexistent_id',
    ]);
    expect(filtered).toEqual(['one_club_man', 'graceful_exit']);

    // Summary evaluation produces seal, honorScore, and zero-emoji epitaph
    const summary = evaluateCareerSummary(state, hltvResults, createRng(99));
    expect(['GOAT', 'HALL OF FAME']).toContain(summary.seal);
    expect(summary.honorScore).toBeGreaterThan(100);
    expect(summary.epitaph.text.length).toBeGreaterThan(0);
    expect(summary.epitaph.text).not.toMatch(/\{[^}]*\}/);
    expect(containsEmoji(summary.epitaph.text)).toBe(false);
    expect(summary.unlockedWorldlineIds).toContain('fix_niko_cologne_2026');
    expect(summary.unlockedLocalIds).toContain('major_mvp_award');

    // Triggering a roster coup on a team WITHOUT Twistzz (e.g. vitality) and later joining liquid
    // must NOT falsely unlock bench_twistzz_no_mountain
    const nonTwistzzCoupState: CareerState = {
      ...state,
      currentTeamId: 'liquid',
      currentDate: { year: 2026, month: 12, period: 'late' },
      worldlineFlags: ['roster_coup_triggered'],
      gapEvents: [
        {
          date: { year: 2024, month: 5, period: 'mid' },
          eventId: 'lore_roster_power_struggle',
          choiceId: 'push_rebuild',
          effectsApplied: { worldlineFlag: 'roster_coup_triggered' },
          context: { teamId: 'vitality', teammate: 'ZywOo', rating: 1.1 },
        },
      ],
    };
    expect(evaluateCareerAchievements(nonTwistzzCoupState, hltvResults)).not.toContain(
      'bench_twistzz_no_mountain',
    );
  });
});
