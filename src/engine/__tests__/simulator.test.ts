import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ERA_END_YEAR, EVENTS, getEraByYear } from '../../data';
import type { CareerState, CareerStepInput, HistoricalEraEvent } from '../../types';
import { getTeamById, getTeamSnapshotForYear, simulateLOD3Prelims } from '../matchEngine';
import { renderGapEventNarrative } from '../narrative';
import { createRng } from '../prng';
import {
  SETUP_POINT_BUDGET,
  compareSimDate,
  createCareer,
  evaluateTournamentEligibility,
  formatSimDate,
  generateTransferOffers,
  rollDebutYearOptions,
  rollTalentPool,
  stepCareer,
  validateAllocatedPoints,
} from '../simulator';

function runFullDestinyCareer(seed: number, overrides: Partial<Parameters<typeof createCareer>[0]> = {}) {
  let state = createCareer({
    mode: 'destiny',
    seed,
    ...overrides,
  });

  const stepKinds: string[] = [];
  const datesVisited: string[] = [formatSimDate(state.currentDate)];

  let guard = 0;
  while (state.status !== 'finished' && guard < 600) {
    const prevDate = state.currentDate;
    const res = stepCareer(state);
    stepKinds.push(res.kind);

    // Date must never move backwards
    expect(compareSimDate(res.state.currentDate, prevDate)).toBeGreaterThanOrEqual(0);
    if (
      res.kind === 'tournament_completed' ||
      res.kind === 'qualifier_failed' ||
      res.kind === 'final_started' ||
      res.kind === 'annual_review'
    ) {
      expect(compareSimDate(res.state.currentDate, prevDate)).toBeGreaterThan(0);
      datesVisited.push(formatSimDate(res.state.currentDate));
    }

    state = res.state;
    guard += 1;
  }

  expect(guard).toBeLessThan(600);
  expect(state.status).toBe('finished');
  return { state, stepKinds, datesVisited };
}

describe('engine architectural redlines', () => {
  it('contains zero React, DOM, localStorage, or Math.random usage in src/engine modules', () => {
    const engineFiles = [
      'prng.ts',
      'ratingEngine.ts',
      'matchEngine.ts',
      'simulator.ts',
      'narrative.ts',
      'hltvEngine.ts',
      'index.ts',
    ];
    const forbidden = [
      /from\s+['"]react['"]/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\blocalStorage\b/,
      /\bMath\.random\b/,
      /\bDate\.now\b/,
    ];

    for (const file of engineFiles) {
      const raw = readFileSync(resolve(process.cwd(), 'src/engine', file), 'utf8');
      const codeOnly = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const pattern of forbidden) {
        expect(pattern.test(codeOnly), `Forbidden pattern ${pattern} found in src/engine/${file}`).toBe(
          false,
        );
      }
    }
  });
});

describe('simulator: setup helpers and deterministic replay', () => {
  it('rolls 3 distinct debut years, 10 unique talents, and validates 60-point allocation budget', () => {
    const years = rollDebutYearOptions(createRng(42), 3);
    expect(years).toHaveLength(3);
    expect(new Set(years).size).toBe(3);
    expect(years[0]!).toBeLessThan(years[1]!);
    expect(years[1]!).toBeLessThan(years[2]!);

    const pool = rollTalentPool(createRng(42), 10);
    expect(pool).toHaveLength(10);
    expect(new Set(pool.map((t) => t.id)).size).toBe(10);

    expect(
      validateAllocatedPoints({ aim: 15, sense: 10, clutch: 10, utility: 10, comms: 5, mentality: 10 }),
    ).toBe(true);
    expect(
      validateAllocatedPoints({ aim: 20, sense: 10, clutch: 10, utility: 10, comms: 5, mentality: 10 }),
    ).toBe(false);
    expect(SETUP_POINT_BUDGET).toBe(60);

    expect(() =>
      createCareer({
        mode: 'steer',
        seed: 42,
        allocatedPoints: { aim: 30, sense: 20, clutch: 20, utility: 10, comms: 10, mentality: 10 },
      }),
    ).toThrow();
  });

  it('replays the exact same career timeline, tournaments, ratings, and ending for identical seed', () => {
    const runA = runFullDestinyCareer(20250401, { debutYear: 2022, region: 'EU', countryCode: 'DK' });
    const runB = runFullDestinyCareer(20250401, { debutYear: 2022, region: 'EU', countryCode: 'DK' });

    expect(runA.stepKinds).toEqual(runB.stepKinds);
    expect(runA.datesVisited).toEqual(runB.datesVisited);
    expect(runA.state).toEqual(runB.state);
    expect(runA.state.tournaments.length).toBeGreaterThan(5);
    expect(runA.state.annualSummaries.length).toBeGreaterThanOrEqual(1);
  });

  it('runs steer mode and destiny mode through the exact same state machine with deterministic replay', () => {
    const runSteer = (seed: number) => {
      let state = createCareer({
        mode: 'steer',
        seed,
        playerId: 'steerPro',
        region: 'APAC',
        countryCode: 'CN',
        tRole: 'AWPer',
        ctRole: 'AWPer',
        isIGL: false,
        debutYear: 2024,
        debutAge: 18,
        allocatedPoints: { aim: 16, sense: 10, clutch: 12, utility: 6, comms: 6, mentality: 10 },
        talentIds: ['generational_prodigy', 'clutch_minister', 'fan_favorite_aura'],
        initialTeamId: 'tyloo',
      });

      let pausesSeen = 0;
      let guard = 0;
      while (state.status !== 'finished' && guard < 400) {
        const input: CareerStepInput = {};
        if (state.pendingDecision) {
          pausesSeen += 1;
          input.decisionChoiceId = state.pendingDecision.options[0]!.id;
        }
        if (state.activeFinal?.pendingTacticalDecision) {
          pausesSeen += 1;
          input.tacticalChoiceId = state.activeFinal.pendingTacticalDecision.options[0]!.id;
        }
        state = stepCareer(state, input).state;
        guard += 1;
      }
      return { state, pausesSeen };
    };

    const first = runSteer(8848);
    const second = runSteer(8848);

    expect(first.pausesSeen).toBeGreaterThan(0);
    expect(first.state).toEqual(second.state);
    expect(first.state.status).toBe('finished');

    // Never double-roll more than 2 gap events onto a single tournament jump date, and always populate oppTeamId
    const gapCountsByDate = new Map<string, number>();
    for (const ev of first.state.gapEvents) {
      const key = formatSimDate(ev.date);
      gapCountsByDate.set(key, (gapCountsByDate.get(key) ?? 0) + 1);
      expect(ev.context.oppTeamId).toBeTruthy();
      expect(ev.context.oppTeamId).not.toBe(ev.context.teamId);
    }
    for (const count of gapCountsByDate.values()) {
      expect(count).toBeLessThanOrEqual(2);
    }
  });

  it('returns the resolved career_event log in stepResult.gapEvents and keeps MVP/EVP mutually exclusive on LOD-3 finals', () => {
    let sawCareerEventLog = false;
    for (let seed = 1; seed <= 25 && !sawCareerEventLog; seed += 1) {
      let state = createCareer({
        mode: 'steer',
        seed,
        debutYear: 2023,
        debutAge: 20,
        region: 'EU',
        countryCode: 'FR',
        initialTeamId: 'vitality',
      });
      for (let step = 0; step < 120 && state.status !== 'finished'; step += 1) {
        const wasCareerEvent = state.pendingDecision?.kind === 'career_event';
        const input: CareerStepInput = {};
        if (state.pendingDecision) {
          input.decisionChoiceId = state.pendingDecision.options[0]!.id;
        }
        if (state.activeFinal?.pendingTacticalDecision) {
          input.tacticalChoiceId = state.activeFinal.pendingTacticalDecision.options[0]!.id;
        }
        const res = stepCareer(state, input);
        if (wasCareerEvent) {
          sawCareerEventLog = true;
          expect(res.gapEvents).toHaveLength(1);
          expect(res.gapEvents[0]!.context.oppTeamId).toBeTruthy();
        }
        if (res.tournament) {
          expect(res.tournament.wonMvp && res.tournament.wonEvp).toBe(false);
        }
        state = res.state;
      }
    }
    expect(sawCareerEventLog).toBe(true);
  });

  it('captures departing team context before transferTierUp and re-evaluates eligibility on mid-jump transfers', () => {
    const poachEvent = EVENTS.find((ev) => ev.id === 'turn_giant_poach')!;
    const base = createCareer({
      mode: 'steer',
      seed: 6101,
      debutYear: 2024,
      debutAge: 19,
      region: 'APAC',
      countryCode: 'CN',
      initialTeamId: 'tyloo',
    });

    // Steer mode: resolving accept_giant_offer must record departing team ("tyloo") in context.teamId
    const pendingPoachState: CareerState = {
      ...base,
      currentDate: { year: 2024, month: 2, period: 'early' },
      recentRatings: [1.18, 1.2],
      pendingDecision: {
        id: 'event_turn_giant_poach_2024_5',
        kind: 'career_event',
        date: { year: 2024, month: 5, period: 'mid' },
        title: poachEvent.textTemplate,
        eventId: poachEvent.id,
        event: poachEvent,
        options: poachEvent.choices!.map((c) => ({
          id: c.id,
          label: c.label,
          autoWeight: c.autoWeight,
        })),
      },
    };
    const resolved = stepCareer(pendingPoachState, { decisionChoiceId: 'accept_giant_offer' });
    expect(resolved.state.currentTeamId).not.toBe('tyloo');
    expect(resolved.gapEvents).toHaveLength(1);
    expect(resolved.gapEvents[0]!.context.teamId).toBe('tyloo');
    expect(resolved.gapEvents[0]!.context.teamId).not.toBe(resolved.state.currentTeamId);

    // Destiny mode: mid-jump transferTierUp must preserve old team in log and never enter an ineligible tournament
    let sawDestinyPoach = false;
    for (let seed = 1; seed <= 80 && !sawDestinyPoach; seed += 1) {
      let state = createCareer({
        mode: 'destiny',
        seed,
        debutYear: 2024,
        debutAge: 19,
        region: 'APAC',
        countryCode: 'CN',
        initialTeamId: 'tyloo',
      });
      state = { ...state, recentRatings: [1.22, 1.24, 1.2] };
      for (let step = 0; step < 30 && state.status !== 'finished'; step += 1) {
        const prevTeam = state.currentTeamId;
        const res = stepCareer(state);
        const poachLog = res.gapEvents.find(
          (ev) => ev.eventId === 'turn_giant_poach' && ev.choiceId === 'accept_giant_offer',
        );
        if (poachLog && res.state.currentTeamId !== prevTeam) {
          sawDestinyPoach = true;
          expect(poachLog.context.teamId).toBe(prevTeam);
          if (res.tournament) {
            const era = getEraByYear(res.tournament.year)!;
            const sched = era.schedule.find((t) => t.id === res.tournament!.tournamentId)!;
            const newTeam = getTeamById(res.state.currentTeamId);
            const newSnap = getTeamSnapshotForYear(res.state.currentTeamId, era.year);
            expect(
              evaluateTournamentEligibility(newTeam, newSnap, era, sched, 1.2),
            ).not.toBe('ineligible');
          }
          break;
        }
        state = res.state;
      }
    }
    expect(sawDestinyPoach).toBe(true);
  });

  it('does not trigger international English language barrier event for English-native players', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      let state = createCareer({
        mode: 'destiny',
        seed,
        debutYear: 2024,
        debutAge: 20,
        region: 'EU',
        countryCode: 'GB',
        initialTeamId: 'faze',
      });
      for (let step = 0; step < 40 && state.status !== 'finished'; step += 1) {
        state = stepCareer(state).state;
      }
      expect(state.triggeredEventIds).not.toContain('turn_international_language_barrier');
    }
  });
});

describe('simulator: event-driven time jump and invitation eras', () => {
  it('jumps directly across tournaments and annual boundaries without empty period ticks', () => {
    const { state, stepKinds } = runFullDestinyCareer(1337, {
      debutYear: 2023,
      region: 'EU',
      countryCode: 'FR',
      initialTeamId: 'vitality',
    });

    // Every completed tournament step must correspond to a real scheduled tournament in that year
    for (const record of state.tournaments) {
      const era = getEraByYear(record.year)!;
      const scheduled = era.schedule.find((item) => item.id === record.tournamentId);
      expect(scheduled).toBeDefined();
      expect(record.month).toBe(scheduled!.month);
      expect(record.period).toBe(scheduled!.period);
      expect(record.format).toBeDefined();
    }

    // Should have far fewer steps than total 36 periods/year * 5 years = 180 empty ticks
    const nonFinalSteps = stepKinds.filter((k) => k !== 'final_progressed');
    expect(nonFinalSteps.length).toBeLessThan(90);
  });

  it('applies OPEN, PARTNER, and VRS invitation rules distinctly across eras', () => {
    const eraOpen = getEraByYear(2016)!;
    const eraPartner = getEraByYear(2022)!;
    const eraVrs = getEraByYear(2025)!;

    const majorPartner = eraPartner.schedule.find((t) => t.tier === 'MAJOR')!;
    const midTeam = getTeamById('tyloo');
    const midSnap2022 = getTeamSnapshotForYear('tyloo', 2022);
    // In PARTNER era, non-legend team goes through RMR qualifier for Major
    expect(
      evaluateTournamentEligibility(midTeam, midSnap2022, eraPartner, majorPartner, 1.0),
    ).toBe('qualifier');

    const majorVrs = eraVrs.schedule.find((t) => t.id === 'budapest_major_2025')!;
    const vitality = getTeamById('vitality');
    const vitSnap2025 = getTeamSnapshotForYear('vitality', 2025);
    expect(evaluateTournamentEligibility(vitality, vitSnap2025, eraVrs, majorVrs, 1.2)).toBe(
      'direct_invite',
    );

    const openRegionalT2 = eraOpen.schedule.find((t) => t.tier === 'T2' && t.regionScope === 'APAC')!;
    const euTeam = getTeamById('fnatic');
    const fnaticSnap2016 = getTeamSnapshotForYear('fnatic', 2016);
    expect(
      evaluateTournamentEligibility(euTeam, fnaticSnap2016, eraOpen, openRegionalT2, 1.1),
    ).toBe('ineligible');
  });
});

describe('simulator: low-butterfly-effect worldline convergence', () => {
  it('anchors champion to realWinner when eliminated early and matches other realFinalist when upsetting in Semifinal', () => {
    const era2025 = getEraByYear(2025)!;
    const budapest = era2025.schedule.find((t) => t.id === 'budapest_major_2025')!;
    const [realF1, realF2] = budapest.realFinalists;
    // Choose a participant that is NOT one of the two real finalists
    const darkHorseId = budapest.participants.find((id) => id !== realF1 && id !== realF2)!;

    const strongState = createCareer({
      mode: 'destiny',
      seed: 10,
      debutYear: 2025,
      initialTeamId: darkHorseId,
      allocatedPoints: { aim: 20, sense: 10, clutch: 10, utility: 5, comms: 5, mentality: 10 },
    });
    // Boost player stats for semifinal upset test
    const superstarPlayer = {
      ...strongState.player,
      attributes: { aim: 98, sense: 96, clutch: 98, utility: 92, comms: 94, mentality: 96 },
    };
    const weakPlayer = {
      ...strongState.player,
      attributes: { aim: 35, sense: 35, clutch: 35, utility: 35, comms: 35, mentality: 35 },
    };

    let sawEarlyExit = false;
    let sawSemifinalUpsetIntoFinal = false;

    for (let seed = 1; seed <= 80 && (!sawEarlyExit || !sawSemifinalUpsetIntoFinal); seed += 1) {
      if (!sawEarlyExit) {
        const earlyOut = simulateLOD3Prelims(
          {
            player: weakPlayer,
            teamId: darkHorseId,
            era: era2025,
            tournament: budapest,
            qualifiedViaQualifier: false,
          },
          createRng(seed),
        );
        if (!earlyOut.reachedFinal) {
          sawEarlyExit = true;
          expect(earlyOut.record.championId).toBe(budapest.realWinner);
          expect(earlyOut.record.finalists).toEqual(budapest.realFinalists);
        }
      }

      if (!sawSemifinalUpsetIntoFinal) {
        const deepRun = simulateLOD3Prelims(
          {
            player: superstarPlayer,
            teamId: darkHorseId,
            era: era2025,
            tournament: budapest,
            qualifiedViaQualifier: false,
          },
          createRng(seed + 500),
        );
        if (deepRun.reachedFinal) {
          sawSemifinalUpsetIntoFinal = true;
          const semiStage = deepRun.stagesPlayed[deepRun.stagesPlayed.length - 1]!;
          expect(budapest.realFinalists).toContain(semiStage.opponentTeamId);
          const expectedFinalOpp = semiStage.opponentTeamId === realF1 ? realF2 : realF1;
          expect(deepRun.finalOpponentId).toBe(expectedFinalOpp);
        }
      }
    }

    expect(sawEarlyExit).toBe(true);
    expect(sawSemifinalUpsetIntoFinal).toBe(true);
  });
});

describe('simulator: high-tolerance retirement, unemployment, and 2027 hard timeline cap', () => {
  it('allows >= 32yo player to refuse retirement (keep grinding) without forced ending', () => {
    let state = createCareer({
      mode: 'steer',
      seed: 3201,
      debutYear: 2024,
      debutAge: 31, // Turns 32 at 2025 annual review
      region: 'EU',
      countryCode: 'DK',
      isIGL: true,
      initialTeamId: 'astralis',
      allocatedPoints: { aim: 10, sense: 15, clutch: 10, utility: 10, comms: 10, mentality: 5 },
    });

    let sawRetirementPrompt = false;
    let continuedAfterRefusal = false;
    let guard = 0;

    while (state.status !== 'finished' && guard < 200) {
      if (state.pendingDecision?.kind === 'retirement') {
        sawRetirementPrompt = true;
        expect(state.player.age).toBeGreaterThanOrEqual(32);
        const res = stepCareer(state, { decisionChoiceId: 'keep_grinding' });
        state = res.state;
        expect(state.status).toBe('active');
        expect(state.yearsRefusedRetirement).toBeGreaterThanOrEqual(1);
        continuedAfterRefusal = true;
        break;
      }
      const input: CareerStepInput = {};
      if (state.pendingDecision) {
        input.decisionChoiceId = state.pendingDecision.options[0]!.id;
      }
      if (state.activeFinal?.pendingTacticalDecision) {
        input.tacticalChoiceId = state.activeFinal.pendingTacticalDecision.options[0]!.id;
      }
      state = stepCareer(state, input).state;
      guard += 1;
    }

    expect(sawRetirementPrompt).toBe(true);
    expect(continuedAfterRefusal).toBe(true);

    // Advance further to confirm career still actively progresses after refusing retirement
    const nextStep = stepCareer(state, {
      decisionChoiceId: state.pendingDecision?.options[0]?.id,
    });
    expect(nextStep.state.status).toBe('active');
  });

  it('applies declining-veteran benching roll when renewing a contract in steer mode', () => {
    const base = createCareer({
      mode: 'steer',
      seed: 3501,
      debutYear: 2025,
      debutAge: 34,
      region: 'EU',
      countryCode: 'DK',
      initialTeamId: 'astralis',
    });
    const pendingTransferState: CareerState = {
      ...base,
      yearsRefusedRetirement: 2,
      recentRatings: [0.82, 0.84],
      pendingDecision: {
        id: 'transfer_2026',
        kind: 'transfer',
        date: { year: 2026, month: 1, period: 'early' },
        title: 'test transfer',
        options: [
          { id: 'astralis', label: 'renew', autoWeight: 50 },
          { id: 'nip', label: 'join', autoWeight: 50 },
        ],
      },
    };
    const renewed = stepCareer(
      pendingTransferState,
      { decisionChoiceId: 'astralis' },
      () => 0.1,
    );
    expect(renewed.state.benched).toBe(true);
  });

  it('forces retirement as unemployed when an aging declining player receives zero offers', () => {
    const baseState = createCareer({
      mode: 'steer',
      seed: 9001,
      debutYear: 2025,
      debutAge: 37,
      region: 'EU',
      countryCode: 'DE',
      tRole: 'Entry',
      ctRole: 'Rotator',
      isIGL: false,
      initialTeamId: 'eu_open_mix',
    });

    const decliningState: CareerState = {
      ...baseState,
      currentDate: { year: 2025, month: 12, period: 'late' },
      benched: true,
      yearsRefusedRetirement: 4,
      recentRatings: [0.68, 0.71, 0.69],
      player: {
        ...baseState.player,
        age: 37,
        attributes: { aim: 34, sense: 38, clutch: 36, utility: 35, comms: 34, mentality: 32 },
        hidden: { potential: 30, attitude: 20, aura: 15, metaFit: 20 },
        talentIds: [],
      },
    };

    // Confirm offer generator legitimately produces 0 offers and non-retention
    const { retained, offers } = generateTransferOffers(decliningState, 2026, 0.69, () => 0.99);
    expect(retained).toBe(false);
    expect(offers).toHaveLength(0);

    // Now drive through annual review -> refuse retirement -> unemployment forced exit
    const annualRes = stepCareer(decliningState, {}, () => 0.99);
    expect(annualRes.state.pendingDecision?.kind).toBe('retirement');

    const refusedRes = stepCareer(annualRes.state, { decisionChoiceId: 'keep_grinding' }, () => 0.99);
    expect(refusedRes.kind).toBe('career_finished');
    expect(refusedRes.state.status).toBe('finished');
    expect(refusedRes.state.retirementReason).toBe('unemployed');
  });

  it('triggers active_legend / rising_prospect ending at the 2027 year-end hard timeline cap', () => {
    let state = createCareer({
      mode: 'destiny',
      seed: 202701,
      debutYear: 2026,
      debutAge: 20,
      region: 'EU',
      countryCode: 'FR',
      initialTeamId: 'vitality',
      allocatedPoints: { aim: 15, sense: 10, clutch: 10, utility: 10, comms: 5, mentality: 10 },
      talentIds: ['lan_stage_beast', 'generational_prodigy', 'iron_mental'],
    });

    let guard = 0;
    while (state.status !== 'finished' && guard < 250) {
      state = stepCareer(state).state;
      guard += 1;
    }

    expect(state.status).toBe('finished');
    expect(state.retirementReason).toBe('timeline_cap_2027');
    expect(state.currentDate).toEqual({ year: ERA_END_YEAR, month: 12, period: 'late' });
    expect(['active_legend', 'rising_prospect']).toContain(state.activeLegendStatus);
  });
});

describe('simulator: historicalEvents.json dual-branch scanning', () => {
  const hundenBugEvent: HistoricalEraEvent = {
    id: 'hist_2020_hunden_bug',
    year: 2020,
    month: 8,
    period: 'late',
    scope: 'team_specific',
    targetTeamIds: ['heroic'],
    title: '2020 Heroic 教练视角 Bug 丑闻',
    involvedPrompt: '队内教练 HUNDEN 在正式比赛中利用观战视角 Bug 东窗事发，ESIC 正在向全队问询。',
    involvedChoices: [
      {
        id: 'cooperate_esic',
        label: '配合 ESIC 调查并与教练切割',
        autoWeight: 70,
        resultText: '{id} 配合调查并稳住 {team} 队内心态，避免了禁赛风波。',
        effects: { mentality: 3, worldlineFlag: 'heroic_hunden_clean' },
      },
      {
        id: 'stay_silent',
        label: '保持沉默静待俱乐部公关',
        autoWeight: 30,
        resultText: '{id} 选择缄默，舆论风暴让 {team} 承受巨大压力。',
        effects: { aura: -10, worldlineFlag: 'heroic_hunden_silent' },
      },
    ],
    observerNewsText: 'ESIC 正式公布教练观战视角 Bug 调查报告，Heroic 教练 HUNDEN 遭到禁赛处罚，引发圈内大地震。',
    sourceUrl: 'https://liquipedia.net/counterstrike/Coaching_Bug_Scandal',
  };

  const cs2LaunchEvent: HistoricalEraEvent = {
    id: 'hist_2023_cs2_launch',
    year: 2023,
    month: 9,
    period: 'late',
    scope: 'era_global',
    title: 'Counter-Strike 2 正式上线',
    involvedPrompt: 'Valve 正式发布 CS2 取代 CS:GO，Sub-tick 与体积烟彻底改变战术生态。',
    involvedChoices: [
      {
        id: 'grind_subtick',
        label: '通宵加练适应 Sub-tick 与新道具',
        autoWeight: 60,
        resultText: '{id} 抢先适应新版本机制，CS2 契合度显著提升。',
        effects: { metaFitDelta: 12, utility: 2, worldlineFlag: 'cs2_early_adopter' },
      },
      {
        id: 'keep_csgo_habits',
        label: '延续 CS:GO 习惯以赛代练',
        autoWeight: 40,
        resultText: '{id} 尝试沿用旧版本肌肉记忆，短期内略显挣扎。',
        effects: { metaFitDelta: -6, worldlineFlag: 'cs2_slow_start' },
      },
    ],
    observerNewsText: 'Valve 正式上线 Counter-Strike 2，全球职业赛场全面切入新引擎时代。',
    sourceUrl: 'https://liquipedia.net/counterstrike/Counter-Strike_2',
  };

  it('pauses for involved choice in steer mode when player is on targetTeamIds and never re-triggers', () => {
    let state = createCareer({
      mode: 'steer',
      seed: 202001,
      playerId: 'stavnTest',
      region: 'EU',
      countryCode: 'DK',
      debutYear: 2020,
      debutAge: 19,
      initialTeamId: 'heroic',
    });
    state = { ...state, currentDate: { year: 2020, month: 7, period: 'mid' } };

    let sawDecision = false;
    let resolvedLogCount = 0;
    const prevMentality = state.player.attributes.mentality;

    for (let i = 0; i < 15 && state.status !== 'finished'; i += 1) {
      const input: CareerStepInput = { historicalEvents: [hundenBugEvent] };
      if (state.pendingDecision) {
        if (state.pendingDecision.eventId === hundenBugEvent.id) {
          sawDecision = true;
          expect(state.pendingDecision.historicalEvent?.id).toBe(hundenBugEvent.id);
          expect(state.pendingDecision.options.map((o) => o.id)).toEqual([
            'cooperate_esic',
            'stay_silent',
          ]);
          input.decisionChoiceId = 'cooperate_esic';
        } else {
          input.decisionChoiceId = state.pendingDecision.options[0]!.id;
        }
      }
      if (state.activeFinal?.pendingTacticalDecision) {
        input.tacticalChoiceId = state.activeFinal.pendingTacticalDecision.options[0]!.id;
      }

      const res = stepCareer(state, input);
      for (const log of res.gapEvents) {
        if (log.eventId === hundenBugEvent.id) {
          resolvedLogCount += 1;
          expect(log.historical?.mode).toBe('involved');
          expect(log.choiceId).toBe('cooperate_esic');
          const rendered = renderGapEventNarrative(log, res.state.player, 0, createRng(1));
          expect(rendered.title).toContain(hundenBugEvent.title);
          expect(rendered.body).toContain('stavnTest');
        }
      }
      state = res.state;
      if (state.currentDate.year > 2020) break;
    }

    expect(sawDecision).toBe(true);
    expect(resolvedLogCount).toBe(1);
    expect(state.worldlineFlags).toContain('heroic_hunden_clean');
    expect(state.player.attributes.mentality).toBeGreaterThanOrEqual(prevMentality);
  });

  it('auto-resolves involved choice in destiny mode when player is on targetTeamIds', () => {
    let state = createCareer({
      mode: 'destiny',
      seed: 202002,
      region: 'EU',
      countryCode: 'DK',
      debutYear: 2020,
      debutAge: 19,
      initialTeamId: 'heroic',
    });
    state = { ...state, currentDate: { year: 2020, month: 7, period: 'mid' } };

    let involvedLogs = 0;
    for (let i = 0; i < 20 && state.status !== 'finished'; i += 1) {
      const res = stepCareer(state, { historicalEvents: [hundenBugEvent] });
      expect(res.state.pendingDecision).toBeNull();
      for (const log of res.gapEvents) {
        if (log.eventId === hundenBugEvent.id) {
          involvedLogs += 1;
          expect(log.historical?.mode).toBe('involved');
          expect(['cooperate_esic', 'stay_silent']).toContain(log.choiceId);
        }
      }
      state = res.state;
      if (state.currentDate.year > 2020) break;
    }

    expect(involvedLogs).toBe(1);
    expect(
      state.worldlineFlags.includes('heroic_hunden_clean') ||
        state.worldlineFlags.includes('heroic_hunden_silent'),
    ).toBe(true);
  });

  it('silently emits observerNewsText without pausing or applying effects when player is not on targetTeamIds', () => {
    let state = createCareer({
      mode: 'steer',
      seed: 202003,
      region: 'EU',
      countryCode: 'DK',
      debutYear: 2020,
      debutAge: 21,
      initialTeamId: 'astralis',
    });
    state = { ...state, currentDate: { year: 2020, month: 7, period: 'mid' } };

    let observerLogs = 0;
    for (let i = 0; i < 20 && state.status !== 'finished'; i += 1) {
      const input: CareerStepInput = { historicalEvents: [hundenBugEvent] };
      if (state.pendingDecision) {
        expect(state.pendingDecision.eventId).not.toBe(hundenBugEvent.id);
        input.decisionChoiceId = state.pendingDecision.options[0]!.id;
      }
      if (state.activeFinal?.pendingTacticalDecision) {
        input.tacticalChoiceId = state.activeFinal.pendingTacticalDecision.options[0]!.id;
      }
      const res = stepCareer(state, input);
      for (const log of res.gapEvents) {
        if (log.eventId === hundenBugEvent.id) {
          observerLogs += 1;
          expect(log.historical?.mode).toBe('observer');
          expect(log.historical?.text).toBe(hundenBugEvent.observerNewsText);
          expect(log.choiceId).toBeUndefined();
          expect(log.effectsApplied).toEqual({});
        }
      }
      state = res.state;
      if (state.currentDate.year > 2020) break;
    }

    expect(observerLogs).toBe(1);
    expect(state.worldlineFlags).not.toContain('heroic_hunden_clean');
    expect(state.worldlineFlags).not.toContain('heroic_hunden_silent');
  });

  it('triggers era_global events as involved for any team and catches post-final-tournament year-end historical events', () => {
    // 1. era_global triggers involved choice for non-EU APAC team (tyloo)
    let globalState = createCareer({
      mode: 'steer',
      seed: 202309,
      region: 'APAC',
      countryCode: 'CN',
      debutYear: 2023,
      debutAge: 20,
      initialTeamId: 'tyloo',
    });
    globalState = { ...globalState, currentDate: { year: 2023, month: 8, period: 'early' } };

    let sawGlobalDecision = false;
    for (let i = 0; i < 20 && globalState.status !== 'finished'; i += 1) {
      const input: CareerStepInput = { historicalEvents: [cs2LaunchEvent] };
      if (globalState.pendingDecision) {
        if (globalState.pendingDecision.eventId === cs2LaunchEvent.id) {
          sawGlobalDecision = true;
          input.decisionChoiceId = 'grind_subtick';
        } else {
          input.decisionChoiceId = globalState.pendingDecision.options[0]!.id;
        }
      }
      if (globalState.activeFinal?.pendingTacticalDecision) {
        input.tacticalChoiceId = globalState.activeFinal.pendingTacticalDecision.options[0]!.id;
      }
      const res = stepCareer(globalState, input);
      globalState = res.state;
      if (globalState.currentDate.year > 2023) break;
    }
    expect(sawGlobalDecision).toBe(true);
    expect(globalState.worldlineFlags).toContain('cs2_early_adopter');

    // 2. Late-December historical event after the year's last tournament still fires during year-end transition
    const lateDecEvent: HistoricalEraEvent = {
      ...hundenBugEvent,
      id: 'hist_2020_late_dec_news',
      month: 12,
      period: 'late',
    };
    let yearEndState = createCareer({
      mode: 'destiny',
      seed: 202012,
      region: 'EU',
      countryCode: 'DK',
      debutYear: 2020,
      debutAge: 20,
      initialTeamId: 'astralis',
    });
    yearEndState = { ...yearEndState, currentDate: { year: 2020, month: 12, period: 'mid' } };

    const res = stepCareer(yearEndState, { historicalEvents: [lateDecEvent] });
    expect(res.kind).toBe('annual_review');
    expect(res.gapEvents.some((ev) => ev.eventId === lateDecEvent.id && ev.historical?.mode === 'observer')).toBe(true);
  });
});
