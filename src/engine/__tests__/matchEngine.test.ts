import { describe, expect, it } from 'vitest';
import { getEraByYear } from '../../data';
import type { PlayerProfile } from '../../types';
import {
  WIN_PROB_MAX,
  WIN_PROB_MIN,
  calculateMapWinProbability,
  calculateOpponentEffectivePower,
  createFinalMatchSession,
  generateMapVeto,
  getTeamById,
  getTeamSnapshotForYear,
  getTournamentPlacementLabel,
  mapWinProbToRoundWinProb,
  resolveConvergedOutcome,
  resolveHalfWinProbability,
  resolveTournamentFormat,
  runFinalMatchToCompletion,
  simulateLOD1Tournament,
  simulateLOD2Tournament,
  simulateLOD3Prelims,
  stepFinalMatch,
} from '../matchEngine';
import { createRng } from '../prng';
import { RATING_MAX, RATING_MIN } from '../ratingEngine';
import { createModeConfig } from '../simulator';

function makeTestPlayer(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    id: 'kaze',
    region: 'EU',
    countryCode: 'FR',
    tRole: 'Trader',
    ctRole: 'Rotator',
    isIGL: false,
    age: 22,
    debutYear: 2022,
    attributes: { aim: 88, sense: 84, clutch: 85, utility: 80, comms: 82, mentality: 84 },
    peakAttributes: { aim: 88, sense: 84, clutch: 85, utility: 80, comms: 82, mentality: 84 },
    hidden: { potential: 90, attitude: 82, aura: 75, metaFit: 75 },
    talentIds: ['lan_stage_beast'],
    languageBarrierCleared: true,
    ...overrides,
  };
}

function assertValidMapScore(
  gameVersion: 'CSGO' | 'CS2',
  scoreA: number,
  scoreB: number,
  h1A: number,
  h1B: number,
  h2A: number,
  h2B: number,
  otA: number,
  otB: number,
): void {
  const halfRounds = gameVersion === 'CS2' ? 12 : 15;
  const winTarget = halfRounds + 1;
  expect(h1A + h1B).toBe(halfRounds);
  expect(h1A + h2A + otA).toBe(scoreA);
  expect(h1B + h2B + otB).toBe(scoreB);
  expect(scoreA).not.toBe(scoreB);

  const winnerScore = Math.max(scoreA, scoreB);
  const loserScore = Math.min(scoreA, scoreB);

  if (otA === 0 && otB === 0) {
    expect(winnerScore).toBe(winTarget);
    expect(loserScore).toBeLessThan(halfRounds);
  } else {
    expect(h1A + h2A).toBe(halfRounds);
    expect(h1B + h2B).toBe(halfRounds);
    expect((winnerScore - winTarget) % 3).toBe(0);
    expect(winnerScore - loserScore).toBeGreaterThanOrEqual(2);
    expect(winnerScore - loserScore).toBeLessThanOrEqual(4);
  }
}

describe('matchEngine: logistic win probability bounds', () => {
  it('strictly clamps single-map win probability inside [0.06, 0.94] even under extreme gaps', () => {
    expect(calculateMapWinProbability(80, 80)).toBeCloseTo(0.5, 6);
    expect(calculateMapWinProbability(120, 20)).toBe(WIN_PROB_MAX);
    expect(calculateMapWinProbability(20, 120)).toBe(WIN_PROB_MIN);
    expect(calculateMapWinProbability(92, 80)).toBeGreaterThan(0.5);
    expect(calculateMapWinProbability(92, 80)).toBeLessThan(WIN_PROB_MAX);
  });

  it('normalizes AI opponent effective power monotonically on the same scale as teamPower', () => {
    const tierC = calculateOpponentEffectivePower(60);
    const tierA = calculateOpponentEffectivePower(80);
    const tierS = calculateOpponentEffectivePower(92);
    expect(tierC).toBeLessThan(tierA);
    expect(tierA).toBeLessThan(tierS);
    expect(tierS).toBeLessThan(92);
    expect(tierC).toBeGreaterThan(60);
  });
});

describe('matchEngine: historical BO3 and BO5 map veto', () => {
  it('bans both teams permabans first when in activeMapPool and produces 7 unique steps for BO3 and BO5', () => {
    const era2025 = getEraByYear(2025)!;
    const pool = era2025.activeMapPool;

    const teamA = {
      id: 'vitality',
      name: 'Team Vitality',
      permaban: 'Ancient',
      strongMaps: ['Inferno', 'Dust2', 'Mirage'],
    };
    const teamB = {
      id: 'faze',
      name: 'FaZe Clan',
      permaban: 'Train',
      strongMaps: ['Nuke', 'Mirage', 'Overpass'],
    };

    const bo3 = generateMapVeto('BO3', pool, teamA, teamB, createRng(101));
    expect(bo3.steps).toHaveLength(7);
    expect(bo3.maps).toHaveLength(3);
    expect(bo3.steps[0]!.action).toBe('ban');
    expect(bo3.steps[0]!.map).toBe('Ancient');
    expect(bo3.steps[0]!.text).toBe('1. Team Vitality removed Ancient');
    expect(bo3.steps[1]!.action).toBe('ban');
    expect(bo3.steps[1]!.map).toBe('Train');
    expect(bo3.steps[1]!.text).toBe('2. FaZe Clan removed Train');
    expect(bo3.steps[6]!.action).toBe('decider');
    expect(bo3.steps[6]!.text).toMatch(/^7\. .+ was left over$/);
    expect(new Set(bo3.steps.map((s) => s.map)).size).toBe(7);
    expect(new Set(bo3.maps.map((m) => m.map)).size).toBe(3);
    for (const m of bo3.maps) {
      expect(pool).toContain(m.map);
      expect(m.map).not.toBe('Ancient');
      expect(m.map).not.toBe('Train');
    }

    const bo5 = generateMapVeto('BO5', pool, teamA, teamB, createRng(202511));
    expect(bo5.steps).toHaveLength(7);
    expect(bo5.maps).toHaveLength(5);
    expect(bo5.steps[0]!.map).toBe('Ancient');
    expect(bo5.steps[1]!.map).toBe('Train');
    expect(new Set(bo5.maps.map((m) => m.map)).size).toBe(5);
  });

  it('gracefully falls back when a multi-year snapshot permaban is rotated out of activeMapPool', () => {
    const era2015 = getEraByYear(2015)!;
    const fnatic = getTeamById('fnatic');
    const fnaticSnap = getTeamSnapshotForYear('fnatic', 2015);
    const nip = getTeamById('nip');
    const nipSnap = getTeamSnapshotForYear('nip', 2015);

    const veto = generateMapVeto(
      'BO3',
      era2015.activeMapPool,
      { id: fnatic.id, name: fnatic.name, permaban: fnaticSnap.permaban, strongMaps: fnaticSnap.strongMaps },
      { id: nip.id, name: nip.name, permaban: nipSnap.permaban, strongMaps: nipSnap.strongMaps },
      createRng(2015),
    );

    expect(veto.steps).toHaveLength(7);
    expect(veto.maps).toHaveLength(3);
    expect(new Set(veto.steps.map((s) => s.map)).size).toBe(7);
    for (const step of veto.steps) {
      expect(era2015.activeMapPool).toContain(step.map);
    }
  });
});

describe('matchEngine: final match micro-simulation, 10-player scoreboard, and tactical decisions', () => {
  it('simulates a full BO5 Budapest Major 2025 final with legal CS2 MR12/OT scores and 5+5 scoreboard', () => {
    const era2025 = getEraByYear(2025)!;
    const budapest = era2025.schedule.find((t) => t.id === 'budapest_major_2025')!;
    expect(budapest.finalFormat).toBe('BO5');

    const player = makeTestPlayer();
    const session = createFinalMatchSession(
      {
        player,
        teamId: 'vitality',
        opponentTeamId: 'faze',
        era: era2025,
        tournament: budapest,
      },
      createRng(555),
    );

    const completed = runFinalMatchToCompletion(
      session,
      { player, modeConfig: createModeConfig('destiny') },
      createRng(556),
    );

    expect(completed.status).toBe('completed');
    expect(completed.mapsToWin).toBe(3);
    expect(Math.max(completed.seriesScoreA, completed.seriesScoreB)).toBe(3);
    expect(completed.completedMaps.length).toBe(completed.seriesScoreA + completed.seriesScoreB);
    expect(completed.completedMaps.length).toBeGreaterThanOrEqual(3);
    expect(completed.completedMaps.length).toBeLessThanOrEqual(5);
    expect(completed.winnerTeamId).toBe(
      completed.seriesScoreA === 3 ? 'vitality' : 'faze',
    );
    expect(completed.mvpPlayerId).toBeTruthy();

    for (const map of completed.completedMaps) {
      assertValidMapScore(
        'CS2',
        map.scoreA,
        map.scoreB,
        map.half1A,
        map.half1B,
        map.half2A,
        map.half2B,
        map.overtimeA,
        map.overtimeB,
      );
      expect(map.playerStats).toHaveLength(10);
      expect(map.playerStats.filter((l) => l.teamId === 'vitality')).toHaveLength(5);
      expect(map.playerStats.filter((l) => l.teamId === 'faze')).toHaveLength(5);
      expect(map.playerStats.filter((l) => l.isPlayer)).toHaveLength(1);
      for (const line of map.playerStats) {
        expect(line.rating).toBeGreaterThanOrEqual(RATING_MIN);
        expect(line.rating).toBeLessThanOrEqual(RATING_MAX);
        expect(line.deaths).toBeLessThanOrEqual(map.scoreA + map.scoreB);
        expect(line.adr).toBeGreaterThan(0);
        expect(line.kast).toBeGreaterThan(0);
      }
    }

    expect(completed.allMapsStats).toHaveLength(10);
  });

  it('pauses for tactical choice in steer mode and applies tactical + IGL read probability modifiers', () => {
    // Verify pure probability helper first
    const base = 0.5;
    const withTactics = resolveHalfWinProbability(base, 0.07, false);
    const withIglRead = resolveHalfWinProbability(base, 0.07, true);
    expect(withTactics).toBeCloseTo(0.57, 6);
    expect(withIglRead).toBeCloseTo(0.62, 6);
    expect(resolveHalfWinProbability(0.92, 0.07, true)).toBe(WIN_PROB_MAX);

    const era2019 = getEraByYear(2019)!;
    const katowice = era2019.schedule.find((t) => t.id === 'iem_katowice_major_2019')!;
    const iglPlayer = makeTestPlayer({ isIGL: true, talentIds: ['igl_mastermind'] });
    const steerCfg = createModeConfig('steer');

    let sawPause = false;
    for (let seed = 1; seed <= 12 && !sawPause; seed += 1) {
      let session = createFinalMatchSession(
        {
          player: iglPlayer,
          teamId: 'astralis',
          opponentTeamId: 'ence',
          era: era2019,
          tournament: katowice,
        },
        createRng(seed),
      );
      const rng = createRng(seed + 1000);

      for (let step = 0; step < 30 && session.status !== 'completed'; step += 1) {
        if (session.pendingTacticalDecision) {
          sawPause = true;
          expect(session.pendingTacticalDecision.options).toHaveLength(2);
          // Stepping without choice while paused keeps waiting
          const stillWaiting = stepFinalMatch(session, { player: iglPlayer, modeConfig: steerCfg }, rng);
          expect(stillWaiting.pendingTacticalDecision).not.toBeNull();
          // Supplying a tactical choice advances the match and clears the pause
          session = stepFinalMatch(
            session,
            { player: iglPlayer, modeConfig: steerCfg },
            rng,
            'aggressive_execute',
          );
          expect(session.pendingTacticalDecision).toBeNull();
        } else {
          session = stepFinalMatch(session, { player: iglPlayer, modeConfig: steerCfg }, rng);
        }
      }

      if (session.status === 'completed') {
        for (const map of session.completedMaps) {
          assertValidMapScore(
            'CSGO',
            map.scoreA,
            map.scoreB,
            map.half1A,
            map.half1B,
            map.half2A,
            map.half2B,
            map.overtimeA,
            map.overtimeB,
          );
        }
      }
    }

    expect(sawPause).toBe(true);
  });

  it('simulates LOD-1 and LOD-2 events cleanly with low-butterfly-effect champion anchoring', () => {
    const era2024 = getEraByYear(2024)!;
    const lod1 = era2024.schedule.find((t) => t.lodLevel === 1)!;
    const lod2 = era2024.schedule.find((t) => t.lodLevel === 2)!;
    const player = makeTestPlayer();

    const lod1NonFinalist = lod1.participants.find((id) => !lod1.realFinalists.includes(id))!;
    const r1 = simulateLOD1Tournament(
      { player, teamId: lod1NonFinalist, era: era2024, tournament: lod1, qualifiedViaQualifier: false },
      createRng(41),
    );
    expect(r1.lodLevel).toBe(1);
    expect(r1.stagesPlayed).toHaveLength(1);
    if (r1.placement !== '1st') {
      expect(r1.championId).toBe(lod1.realWinner);
      expect(r1.finalists).toContain(r1.championId);
    }

    const lod2NonFinalist = lod2.participants.find((id) => !lod2.realFinalists.includes(id))!;
    const r2 = simulateLOD2Tournament(
      { player, teamId: lod2NonFinalist, era: era2024, tournament: lod2, qualifiedViaQualifier: false },
      createRng(42),
    );
    expect(r2.lodLevel).toBe(2);
    expect(r2.stagesPlayed.length).toBeGreaterThanOrEqual(1);
    expect(r2.stagesPlayed.length).toBeLessThanOrEqual(2);
    if (r2.placement !== '1st') {
      expect(r2.championId).toBe(lod2.realWinner);
      expect(r2.championId).not.toBe(r2.teamId);
      expect(r2.finalists).toContain(r2.championId);
    }
  });

  it('never crowns an eliminated realWinner, always includes champion in finalists, and keeps MVP/EVP mutually exclusive', () => {
    const era2025 = getEraByYear(2025)!;
    const budapest = era2025.schedule.find((t) => t.id === 'budapest_major_2025')!;
    const epl = era2025.schedule.find((t) => t.id === 'epl_s21_2025')!;
    const weakPlayer = makeTestPlayer({
      attributes: { aim: 35, sense: 35, clutch: 35, utility: 35, comms: 35, mentality: 35 },
      talentIds: [],
    });
    const starPlayer = makeTestPlayer({
      attributes: { aim: 96, sense: 92, clutch: 94, utility: 88, comms: 88, mentality: 92 },
    });

    // When the realWinner (vitality) is eliminated in LOD-3 prelims, it must not still be crowned champion
    let sawVitalityEliminated = false;
    for (let seed = 1; seed <= 80 && !sawVitalityEliminated; seed += 1) {
      const prelim = simulateLOD3Prelims(
        {
          player: weakPlayer,
          teamId: budapest.realWinner,
          era: era2025,
          tournament: budapest,
          qualifiedViaQualifier: false,
        },
        createRng(seed),
      );
      if (!prelim.reachedFinal) {
        sawVitalityEliminated = true;
        expect(prelim.record.championId).not.toBe(budapest.realWinner);
        expect(prelim.record.finalists).not.toContain(budapest.realWinner);
        expect(prelim.record.finalists).toContain(prelim.record.championId);
        expect(new Set(prelim.record.finalists).size).toBe(2);
      }
    }
    expect(sawVitalityEliminated).toBe(true);

    // Direct outcome check for 2nd place on both realWinner and dark-horse teams
    const secondDarkHorse = resolveConvergedOutcome(epl, 'tyloo', '2nd', 'g2');
    expect(secondDarkHorse.championId).toBe(epl.realWinner);
    expect(secondDarkHorse.finalists).toEqual(['tyloo', epl.realWinner]);

    const secondRealWinner = resolveConvergedOutcome(epl, epl.realWinner, '2nd', 'g2');
    expect(secondRealWinner.championId).not.toBe(epl.realWinner);
    expect(secondRealWinner.finalists).toContain(secondRealWinner.championId);
    expect(secondRealWinner.finalists).toContain(epl.realWinner);

    // MVP and EVP must never both be true on the same tournament record
    let sawMvp = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = simulateLOD2Tournament(
        {
          player: starPlayer,
          teamId: 'vitality',
          era: era2025,
          tournament: epl,
          qualifiedViaQualifier: false,
        },
        createRng(seed),
      );
      expect(r.wonMvp && r.wonEvp).toBe(false);
      expect(r.finalists).toContain(r.championId);
      if (r.placement !== '1st') {
        expect(r.championId).not.toBe(r.teamId);
      }
      if (r.wonMvp) sawMvp = true;
    }
    expect(sawMvp).toBe(true);
  });

  it('calibrates final-match round probabilities so single-map upset odds match [0.06, 0.94] instead of collapsing to 0%', () => {
    const pRound12 = mapWinProbToRoundWinProb(0.73, 12);
    expect(pRound12).toBeGreaterThan(0.53);
    expect(pRound12).toBeLessThan(0.58);

    const rng = createRng(40404);
    const trials = 400;
    let wins = 0;
    for (let t = 0; t < trials; t += 1) {
      let a = 0;
      let b = 0;
      while (a < 13 && b < 13 && !(a === 12 && b === 12)) {
        if (rng() < pRound12) a += 1;
        else b += 1;
      }
      if (a === 12 && b === 12) {
        let ot = 0;
        while (true) {
          ot += 1;
          const target = 12 + (ot - 1) * 3 + 4;
          const tie = 12 + ot * 3;
          while (a < target && b < target && !(a === tie && b === tie)) {
            if (rng() < pRound12) a += 1;
            else b += 1;
          }
          if (a === target || b === target) break;
        }
      }
      if (a > b) wins += 1;
    }
    const empiricalMapWinRate = wins / trials;
    expect(empiricalMapWinRate).toBeGreaterThan(0.64);
    expect(empiricalMapWinRate).toBeLessThan(0.82);
  });
});

describe('matchEngine: TournamentFormat fallback and format-aware elimination labels', () => {
  it('resolves explicit formats and falls back to swiss for 2017+ Majors and gsl_groups otherwise', () => {
    expect(resolveTournamentFormat({ tier: 'MAJOR' }, 2026)).toBe('swiss');
    expect(resolveTournamentFormat({ tier: 'MAJOR' }, 2017)).toBe('swiss');
    expect(resolveTournamentFormat({ tier: 'MAJOR' }, 2016)).toBe('gsl_groups');
    expect(resolveTournamentFormat({ tier: 'T1' }, 2025)).toBe('gsl_groups');
    expect(resolveTournamentFormat({ tier: 'T1', format: 'swiss' }, 2025)).toBe('swiss');
    expect(resolveTournamentFormat({ tier: 'T1', format: 'play_in_gsl' }, 2024)).toBe('play_in_gsl');
    expect(resolveTournamentFormat({ tier: 'T1', format: 'double_elim' }, 2024)).toBe('double_elim');
    expect(resolveTournamentFormat({ tier: 'T1', format: 'single_elim' }, 2024)).toBe('single_elim');
    expect(resolveTournamentFormat({ tier: 'T1', format: 'round_robin' }, 2022)).toBe('round_robin');
  });

  it('produces format-accurate elimination labels and never outputs 小组赛出局/小组出局 for Swiss 2026 Cologne Major', () => {
    const baseStats = {
      kills: 20,
      deaths: 20,
      kpr: 0.7,
      surviving: 32,
      adr: 74,
      multiKills: 16,
      kast: 70,
      roundSwing: 0,
      rating: 1.02,
      formTier: 'B' as const,
      formBranch: 'normal' as const,
    };

    // Swiss 2-3 / 1-3 / 0-3
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'swiss',
        tier: 'MAJOR',
        year: 2026,
        stagesPlayed: [{ stage: 'Stage2', opponentTeamId: 'faze', won: false, scoreFor: 1, scoreAgainst: 2, playerStats: baseStats }],
        playerStats: baseStats,
      }),
    ).toBe('瑞士轮 2-3 止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'swiss',
        tier: 'MAJOR',
        year: 2026,
        stagesPlayed: [{ stage: 'Stage1', opponentTeamId: 'faze', won: false, scoreFor: 0, scoreAgainst: 2, playerStats: { ...baseStats, rating: 0.9 } }],
        playerStats: { ...baseStats, rating: 0.9 },
      }),
    ).toBe('瑞士轮 1-3 止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'swiss',
        tier: 'MAJOR',
        year: 2026,
        stagesPlayed: [{ stage: 'Stage1', opponentTeamId: 'faze', won: false, scoreFor: 0, scoreAgainst: 2, playerStats: { ...baseStats, rating: 0.72 } }],
        playerStats: { ...baseStats, rating: 0.72 },
      }),
    ).toBe('瑞士轮 0-3 止步');

    // Other 5 formats
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'gsl_groups',
        tier: 'T1',
        year: 2024,
        stagesPlayed: [],
        playerStats: baseStats,
      }),
    ).toBe('GSL 小组赛止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'play_in_gsl',
        tier: 'T1',
        year: 2024,
        stagesPlayed: [{ stage: 'PlayIn', opponentTeamId: 'faze', won: false, scoreFor: 0, scoreAgainst: 2, playerStats: baseStats }],
        playerStats: baseStats,
      }),
    ).toBe('Play-In 阶段止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'play_in_gsl',
        tier: 'T1',
        year: 2024,
        stagesPlayed: [{ stage: 'GroupStage', opponentTeamId: 'faze', won: false, scoreFor: 1, scoreAgainst: 2, playerStats: baseStats }],
        playerStats: baseStats,
      }),
    ).toBe('GSL 小组赛止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'double_elim',
        tier: 'T1',
        year: 2024,
        stagesPlayed: [],
        playerStats: baseStats,
      }),
    ).toBe('败者组止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'single_elim',
        tier: 'T1',
        year: 2024,
        stagesPlayed: [],
        playerStats: baseStats,
      }),
    ).toBe('单败淘汰止步');
    expect(
      getTournamentPlacementLabel({
        placement: 'GroupStage',
        format: 'round_robin',
        tier: 'T1',
        year: 2021,
        stagesPlayed: [],
        playerStats: baseStats,
      }),
    ).toBe('循环赛止步');

    // Live simulation check on 2026 Cologne Major early exit
    const era2026 = getEraByYear(2026)!;
    const cologneMajor = era2026.schedule.find((t) => t.id === 'iem_cologne_major_2026')!;
    const weakPlayer = makeTestPlayer({
      attributes: { aim: 35, sense: 35, clutch: 35, utility: 35, comms: 35, mentality: 35 },
      talentIds: [],
    });

    let sawSwissElim = false;
    for (let seed = 1; seed <= 50 && !sawSwissElim; seed += 1) {
      const prelim = simulateLOD3Prelims(
        {
          player: weakPlayer,
          teamId: 'tyloo',
          era: era2026,
          tournament: cologneMajor,
          qualifiedViaQualifier: false,
        },
        createRng(seed),
      );
      if (!prelim.reachedFinal && prelim.record.placement === 'GroupStage') {
        sawSwissElim = true;
        expect(prelim.record.format).toBe('swiss');
        const label = getTournamentPlacementLabel(prelim.record);
        expect(label).toMatch(/^瑞士轮 [012]-3 止步$/);
        expect(label).not.toContain('小组');
      }
    }
    expect(sawSwissElim).toBe(true);
  });
});
