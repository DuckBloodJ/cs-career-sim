import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { ACHIEVEMENTS, CT_ROLES, EVENTS, T_ROLES } from '../src/data';
import {
  calculateBasePower,
  compareSimDate,
  createCareer,
  createRng,
  evaluateCareerSummary,
  evaluateHltvTop20,
  rollTalentPool,
  stepCareer,
  weightedPick,
} from '../src/engine';
import type {
  CTRole,
  CareerStepInput,
  GameMode,
  HltvAnnualResult,
  PlayerAttributes,
  RetirementReason,
  TRole,
  TalentConfig,
} from '../src/types';

export interface MonteCarloOptions {
  runs: number;
  seed: number;
  outDir: string;
  writeFiles: boolean;
}

export interface PercentileStats {
  count: number;
  mean: number;
  p10: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
}

export interface TargetCheck {
  id: string;
  label: string;
  actual: string;
  target: string;
  pass: boolean;
}

export interface EventStatRow {
  id: string;
  category: string;
  baseWeight: number;
  cooldownPolicy: string;
  totalTriggers: number;
  careersTriggered: number;
  careerTriggerRatePct: number;
  maxTriggersPerCareer: number;
  ratioToRegularMedian: number | null;
  note?: string;
}

export interface AchievementStatRow {
  id: string;
  name: string;
  scope: 'local' | 'worldline';
  tier: 'standard' | 'epic_hidden';
  unlockCount: number;
  unlockRatePct: number;
}

export interface AgeBracketStats {
  bracket: string;
  seasons: number;
  avgAim: number;
  avgBasePower: number;
  avgRating: number;
}

export interface MonteCarloReport {
  meta: {
    runs: number;
    seed: number;
    durationMs: number;
    errorsCount: number;
    debutYears: Record<string, number>;
    modes: Record<GameMode, number>;
    iglRatioPct: number;
    regions: Record<string, number>;
  };
  ratings: {
    careerAvg: PercentileStats;
    tournamentAll: PercentileStats;
    t1Events: PercentileStats;
    playoffStages: PercentileStats;
    byTRole: Record<TRole, number>;
    byCTRole: Record<CTRole, number>;
    iglMean: number;
    nonIglMean: number;
    starRoleNonIglMean: number;
    starMinusIglDiff: number;
  };
  hltv: {
    totalSeasons: number;
    activeT1Seasons: number;
    anyT1Seasons: number;
    top20Count: number;
    top10Count: number;
    top1Count: number;
    top20RateActiveT1Pct: number;
    top10RateActiveT1Pct: number;
    top1RateActiveT1Pct: number;
    top20RateAnyT1Pct: number;
    top1RateAnyT1Pct: number;
    careersWithTop20Pct: number;
    careersWithTop1Pct: number;
    sub100ActiveT1Seasons: number;
    sub100Top20Count: number;
    sub100Top10Count: number;
    sub100Top20RateOfSub100Pct: number;
    sub100ShareOfTop20Pct: number;
  };
  tournaments: {
    totalPlayed: number;
    qualifierAttempts: number;
    qualifierPasses: number;
    qualifierPassRatePct: number;
    qualifierByTier: Record<'MAJOR' | 'T1' | 'T2', { attempts: number; passes: number; passRatePct: number }>;
    careersWithMajorTitlePct: number;
    careersWithMultiMajorPct: number;
    careersWithGrandSlamPct: number;
    lod3FinalsTotal: number;
    careersWithLod3FinalPct: number;
    lod3FinalWinRatePct: number;
  };
  longevity: {
    avgCareerSeasons: number;
    avgTeamsPerCareer: number;
    avgRetirementAgeAll: number;
    non2027SampleCount: number;
    avgRetirementAgeNon2027: number;
    avgAgeByReason: Record<string, number>;
    retirementReasonCounts: Record<string, number>;
    retirementReasonPct: Record<string, number>;
    abruptEndingTotalPct: number;
    ageCurve: AgeBracketStats[];
  };
  events: {
    regularEventMedianTriggers: number;
    maxRegularToMedianRatio: number;
    deadRegularEventIds: string[];
    overrepresentedRegularEventIds: string[];
    items: EventStatRow[];
  };
  achievements: {
    deadAchievementIds: string[];
    outOfBandStandardIds: string[];
    outOfBandEpicIds: string[];
    items: AchievementStatRow[];
  };
  checks: TargetCheck[];
  allChecksPassed: boolean;
}

const DEBUT_YEARS = [2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025] as const;
const T_ROLE_IDS: readonly TRole[] = T_ROLES.map((r) => r.id as TRole);
const CT_ROLE_IDS: readonly CTRole[] = CT_ROLES.map((r) => r.id as CTRole);
const STAR_T_ROLES = new Set<TRole>(['AWPer', 'Trader', 'Entry']);

const EPIC_HIDDEN_ACHIEVEMENT_IDS = new Set<string>([
  'fix_niko_cologne_2026',
  'bench_twistzz_no_mountain',
  'cncs_major_champion',
  'apac_major_champion',
  'hltv_top1_crowned',
  'igl_major_mastermind',
  'major_mvp_award',
  'empty_frag_king',
  'cs_pension_collector',
  'retired_abstract_ending',
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return round2((part / total) * 100);
}

function computePercentiles(values: number[]): PercentileStats {
  if (values.length === 0) {
    return { count: 0, mean: 0, p10: 0, p50: 0, p90: 0, p95: 0, p99: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  let sum = 0;
  for (const v of sorted) sum += v;
  const at = (q: number): number => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))));
    return round3(sorted[idx]!);
  };
  return {
    count: sorted.length,
    mean: round3(sum / sorted.length),
    p10: at(0.1),
    p50: at(0.5),
    p90: at(0.9),
    p95: at(0.95),
    p99: at(0.99),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function pickSteerTalents(rng: () => number): string[] {
  const pool = rollTalentPool(rng, 10);
  const rarityScore: Record<TalentConfig['rarity'], number> = { SSR: 4, SR: 3, R: 2, N: 1 };
  const ranked = pool
    .map((talent) => ({ talent, score: rarityScore[talent.rarity] + (rng() - 0.5) * 1.5 }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.talent);
  const chosen: string[] = [];
  const excluded = new Set<string>();
  for (const t of ranked) {
    if (chosen.length >= 3) break;
    if (excluded.has(t.id)) continue;
    chosen.push(t.id);
    for (const ex of t.exclusiveWith) excluded.add(ex);
  }
  return chosen;
}

function buildSteerAllocation(
  tRole: TRole,
  ctRole: CTRole,
  isIGL: boolean,
  rng: () => number,
): PlayerAttributes {
  const keys: Array<keyof PlayerAttributes> = [
    'aim',
    'sense',
    'clutch',
    'utility',
    'comms',
    'mentality',
  ];
  const tWeights = T_ROLES.find((r) => r.id === tRole)!.attrWeights;
  const ctWeights = CT_ROLES.find((r) => r.id === ctRole)!.attrWeights;
  const weighted = keys.map((k) => {
    let w = 0.5 * tWeights[k] + 0.5 * ctWeights[k];
    if (isIGL && (k === 'sense' || k === 'comms')) w += 0.12;
    return { item: k, weight: Math.max(0.05, w) };
  });
  const alloc: PlayerAttributes = {
    aim: 0,
    sense: 0,
    clutch: 0,
    utility: 0,
    comms: 0,
    mentality: 0,
  };
  for (let i = 0; i < 60; i += 1) {
    alloc[weightedPick(weighted, rng)] += 1;
  }
  return alloc;
}

function isPlayoffStage(stage: string): boolean {
  const lower = stage.toLowerCase();
  return (
    lower.includes('playoff') ||
    lower.includes('quarter') ||
    lower.includes('semi') ||
    lower.includes('final')
  );
}

function getAgeBracket(age: number): string {
  if (age <= 20) return '17-20';
  if (age <= 24) return '21-24';
  if (age <= 27) return '25-27';
  if (age <= 30) return '28-30';
  if (age <= 33) return '31-33';
  return '34+';
}

export function runMonteCarloSimulation(options: MonteCarloOptions): MonteCarloReport {
  const startedAt = Date.now();
  const masterRng = createRng(options.seed);

  let errorsCount = 0;
  const debutYears: Record<string, number> = {};
  const modes: Record<GameMode, number> = { steer: 0, destiny: 0 };
  const regions: Record<string, number> = {};
  let iglCareers = 0;

  // Rating accumulators
  const careerAvgRatings: number[] = [];
  const allTournamentRatings: number[] = [];
  const t1TournamentRatings: number[] = [];
  const playoffStageRatings: number[] = [];
  const tRoleRatingAgg: Record<TRole, { sum: number; count: number }> = {
    Entry: { sum: 0, count: 0 },
    Trader: { sum: 0, count: 0 },
    Lurker: { sum: 0, count: 0 },
    AWPer: { sum: 0, count: 0 },
    Support: { sum: 0, count: 0 },
  };
  const ctRoleRatingAgg: Record<CTRole, { sum: number; count: number }> = {
    Anchor: { sum: 0, count: 0 },
    Rotator: { sum: 0, count: 0 },
    AWPer: { sum: 0, count: 0 },
    Support: { sum: 0, count: 0 },
  };
  let iglRatingSum = 0;
  let iglRatingCount = 0;
  let nonIglRatingSum = 0;
  let nonIglRatingCount = 0;
  let starNonIglRatingSum = 0;
  let starNonIglRatingCount = 0;

  // HLTV accumulators
  let totalSeasons = 0;
  let activeT1Seasons = 0;
  let anyT1Seasons = 0;
  let top20Count = 0;
  let top10Count = 0;
  let top1Count = 0;
  let careersWithTop20 = 0;
  let careersWithTop1 = 0;
  let sub100ActiveT1Seasons = 0;
  let sub100Top20Count = 0;
  let sub100Top10Count = 0;

  // Tournament & qualifier accumulators
  let totalPlayedTournaments = 0;
  let qualifierAttempts = 0;
  let qualifierPasses = 0;
  const qualifierByTier: Record<'MAJOR' | 'T1' | 'T2', { attempts: number; passes: number }> = {
    MAJOR: { attempts: 0, passes: 0 },
    T1: { attempts: 0, passes: 0 },
    T2: { attempts: 0, passes: 0 },
  };
  let careersWithMajorTitle = 0;
  let careersWithMultiMajor = 0;
  let careersWithGrandSlam = 0;
  let lod3FinalsTotal = 0;
  let lod3FinalWins = 0;
  let careersWithLod3Final = 0;

  // Longevity & retirement accumulators
  let totalCareerSeasons = 0;
  let totalUniqueTeams = 0;
  let retirementAgeAllSum = 0;
  let non2027SampleCount = 0;
  let retirementAgeNon2027Sum = 0;
  const retirementReasonCounts: Record<string, number> = {
    graceful_retirement: 0,
    unemployed: 0,
    timeline_cap_2027: 0,
    abrupt_switch_game: 0,
    abrupt_vac: 0,
    abrupt_matchfix: 0,
  };
  const retirementAgeByReason: Record<string, { sum: number; count: number }> = {};

  const ageBracketAgg = new Map<
    string,
    { seasons: number; aimSum: number; basePowerSum: number; ratingSum: number }
  >();
  for (const b of ['17-20', '21-24', '25-27', '28-30', '31-33', '34+']) {
    ageBracketAgg.set(b, { seasons: 0, aimSum: 0, basePowerSum: 0, ratingSum: 0 });
  }

  // Event & Achievement accumulators
  const eventTotalTriggers = new Map<string, number>();
  const eventCareersTriggered = new Map<string, number>();
  const eventMaxPerCareer = new Map<string, number>();
  for (const ev of EVENTS) {
    eventTotalTriggers.set(ev.id, 0);
    eventCareersTriggered.set(ev.id, 0);
    eventMaxPerCareer.set(ev.id, 0);
  }
  const achievementCounts = new Map<string, number>();
  for (const ach of ACHIEVEMENTS) {
    achievementCounts.set(ach.id, 0);
  }

  const roleComboCount = T_ROLE_IDS.length * CT_ROLE_IDS.length;

  for (let runIdx = 0; runIdx < options.runs; runIdx += 1) {
    try {
      const debutYear = DEBUT_YEARS[runIdx % DEBUT_YEARS.length]!;
      const mode: GameMode =
        Math.floor(runIdx / DEBUT_YEARS.length) % 2 === 0 ? 'steer' : 'destiny';
      const comboIdx =
        Math.floor(runIdx / (DEBUT_YEARS.length * 2)) % roleComboCount;
      const tRole = T_ROLE_IDS[Math.floor(comboIdx / CT_ROLE_IDS.length)]!;
      const ctRole = CT_ROLE_IDS[comboIdx % CT_ROLE_IDS.length]!;
      const isIGL = masterRng() < 0.18;
      const careerSeed = ((options.seed ^ Math.imul(runIdx + 1, 2654435761)) >>> 0) || 1;
      const setupRng = createRng((careerSeed ^ 0x517cc1b7) >>> 0);
      const decisionRng = createRng((careerSeed ^ 0x85ebca6b) >>> 0);

      let state = createCareer({
        mode,
        seed: careerSeed,
        debutYear,
        tRole,
        ctRole,
        isIGL,
        ...(mode === 'steer'
          ? {
              talentIds: pickSteerTalents(setupRng),
              allocatedPoints: buildSteerAllocation(tRole, ctRole, isIGL, setupRng),
            }
          : {}),
      });

      modes[mode] += 1;
      debutYears[String(debutYear)] = (debutYears[String(debutYear)] ?? 0) + 1;
      regions[state.player.region] = (regions[state.player.region] ?? 0) + 1;
      if (state.player.isIGL) iglCareers += 1;

      const hltvHistory: HltvAnnualResult[] = [];
      let guard = 0;

      while (state.status !== 'finished' && guard < 800) {
        const stepInput: CareerStepInput = {};
        if (state.pendingDecision) {
          stepInput.decisionChoiceId = weightedPick(
            state.pendingDecision.options.map((o) => ({ item: o.id, weight: o.autoWeight })),
            decisionRng,
          );
        }
        if (state.activeFinal?.pendingTacticalDecision) {
          stepInput.tacticalChoiceId = weightedPick(
            state.activeFinal.pendingTacticalDecision.options.map((o) => ({
              item: o.id,
              weight: o.autoWeight,
            })),
            decisionRng,
          );
        }

        const prevPlayer = state.player;
        const result = stepCareer(state, stepInput);
        const subRng = createRng((result.state.rngState ^ 0x9e3779b9) >>> 0);

        if (result.annualSummary) {
          const annual = result.annualSummary;
          const hltvRes = evaluateHltvTop20(result.state, annual, subRng);
          hltvHistory.push(hltvRes);

          // Record age curve using pre-increment season attributes
          const bracket = getAgeBracket(annual.age);
          const agg = ageBracketAgg.get(bracket)!;
          agg.seasons += 1;
          agg.aimSum += prevPlayer.attributes.aim;
          agg.basePowerSum += calculateBasePower(prevPlayer);
          agg.ratingSum += annual.avgRating;

          totalSeasons += 1;
          if (annual.t1TournamentsPlayed >= 1) anyT1Seasons += 1;
          if (annual.t1TournamentsPlayed >= 2) {
            activeT1Seasons += 1;
            const isSub100 = annual.avgT1Rating < 1.0;
            if (isSub100) sub100ActiveT1Seasons += 1;
            if (hltvRes.rank !== null) {
              top20Count += 1;
              if (hltvRes.rank <= 10) top10Count += 1;
              if (hltvRes.rank === 1) top1Count += 1;
              if (isSub100) {
                sub100Top20Count += 1;
                if (hltvRes.rank <= 10) sub100Top10Count += 1;
              }
            }
          } else if (hltvRes.rank !== null) {
            // Track even if unexpectedly ranked with <2 T1 events
            top20Count += 1;
            if (hltvRes.rank <= 10) top10Count += 1;
            if (hltvRes.rank === 1) top1Count += 1;
          }
        }

        state = result.state;
        guard += 1;
      }

      if (state.status !== 'finished') {
        errorsCount += 1;
        continue;
      }

      const endRng = createRng((state.rngState ^ 0x9e3779b9) >>> 0);
      const summary = evaluateCareerSummary(state, hltvHistory, endRng);

      // Ratings & tournament stats
      const played = state.tournaments.filter((t) => t.placement !== 'QualifierFailed');
      if (played.length > 0) {
        careerAvgRatings.push(summary.careerAvgRating);
      }

      const iglConvertEvent = state.gapEvents.find((ev) => ev.effectsApplied.setIGL === true);
      let careerLod3Finals = 0;
      for (const rec of state.tournaments) {
        if (rec.placement === 'QualifierFailed') {
          qualifierAttempts += 1;
          qualifierByTier[rec.tier].attempts += 1;
          continue;
        }
        totalPlayedTournaments += 1;
        if (rec.qualifiedViaQualifier) {
          qualifierAttempts += 1;
          qualifierPasses += 1;
          qualifierByTier[rec.tier].attempts += 1;
          qualifierByTier[rec.tier].passes += 1;
        }

        const r = rec.playerStats.rating;
        allTournamentRatings.push(r);
        tRoleRatingAgg[state.player.tRole].sum += r;
        tRoleRatingAgg[state.player.tRole].count += 1;
        ctRoleRatingAgg[state.player.ctRole].sum += r;
        ctRoleRatingAgg[state.player.ctRole].count += 1;

        const wasIglAtEvent =
          state.player.isIGL &&
          (!iglConvertEvent ||
            compareSimDate(
              { year: rec.year, month: rec.month, period: rec.period },
              iglConvertEvent.date,
            ) >= 0);

        if (wasIglAtEvent) {
          iglRatingSum += r;
          iglRatingCount += 1;
        } else {
          nonIglRatingSum += r;
          nonIglRatingCount += 1;
          if (STAR_T_ROLES.has(state.player.tRole)) {
            starNonIglRatingSum += r;
            starNonIglRatingCount += 1;
          }
        }

        if (rec.tier === 'MAJOR' || rec.tier === 'T1') {
          t1TournamentRatings.push(r);
        }

        for (const st of rec.stagesPlayed) {
          if (isPlayoffStage(st.stage)) {
            playoffStageRatings.push(st.playerStats.rating);
          }
        }

        if (rec.lodLevel === 3 && rec.finalMatch) {
          careerLod3Finals += 1;
          lod3FinalsTotal += 1;
          if (rec.placement === '1st') lod3FinalWins += 1;
        }
      }

      if (careerLod3Finals > 0) careersWithLod3Final += 1;
      if (summary.majorTitles >= 1) careersWithMajorTitle += 1;
      if (summary.majorTitles >= 2) careersWithMultiMajor += 1;
      if (summary.t1Titles >= 4) careersWithGrandSlam += 1;
      if (summary.hltvTop20Appearances >= 1) careersWithTop20 += 1;
      if (summary.bestHltvRank === 1) careersWithTop1 += 1;

      // Longevity & retirement
      totalCareerSeasons += state.annualSummaries.length;
      const uniqueTeams = new Set(state.teamHistory.map((h) => h.teamId));
      totalUniqueTeams += uniqueTeams.size;

      const reason: RetirementReason = state.retirementReason ?? 'timeline_cap_2027';
      retirementReasonCounts[reason] = (retirementReasonCounts[reason] ?? 0) + 1;
      retirementAgeAllSum += state.player.age;
      const reasonAgg = retirementAgeByReason[reason] ?? { sum: 0, count: 0 };
      reasonAgg.sum += state.player.age;
      reasonAgg.count += 1;
      retirementAgeByReason[reason] = reasonAgg;

      if (reason !== 'timeline_cap_2027') {
        non2027SampleCount += 1;
        retirementAgeNon2027Sum += state.player.age;
      }

      // Event triggers
      const perCareerEventCounts = new Map<string, number>();
      for (const gap of state.gapEvents) {
        if (eventTotalTriggers.has(gap.eventId)) {
          eventTotalTriggers.set(gap.eventId, (eventTotalTriggers.get(gap.eventId) ?? 0) + 1);
          perCareerEventCounts.set(gap.eventId, (perCareerEventCounts.get(gap.eventId) ?? 0) + 1);
        }
      }
      for (const [evId, cnt] of perCareerEventCounts.entries()) {
        eventCareersTriggered.set(evId, (eventCareersTriggered.get(evId) ?? 0) + 1);
        if (cnt > (eventMaxPerCareer.get(evId) ?? 0)) {
          eventMaxPerCareer.set(evId, cnt);
        }
      }

      // Achievements
      for (const achId of summary.unlockedAchievementIds) {
        achievementCounts.set(achId, (achievementCounts.get(achId) ?? 0) + 1);
      }
    } catch (err) {
      if (errorsCount === 0) {
        console.error(`[sim:balance] First error on run #${runIdx}:`, err);
      }
      errorsCount += 1;
    }
  }

  const validRuns = Math.max(1, options.runs - errorsCount);
  const careerAvgStats = computePercentiles(careerAvgRatings);
  const tournamentAllStats = computePercentiles(allTournamentRatings);
  const t1EventsStats = computePercentiles(t1TournamentRatings);
  const playoffStageStats = computePercentiles(playoffStageRatings);

  const byTRole = Object.fromEntries(
    T_ROLE_IDS.map((role) => [
      role,
      tRoleRatingAgg[role].count > 0
        ? round3(tRoleRatingAgg[role].sum / tRoleRatingAgg[role].count)
        : 0,
    ]),
  ) as Record<TRole, number>;

  const byCTRole = Object.fromEntries(
    CT_ROLE_IDS.map((role) => [
      role,
      ctRoleRatingAgg[role].count > 0
        ? round3(ctRoleRatingAgg[role].sum / ctRoleRatingAgg[role].count)
        : 0,
    ]),
  ) as Record<CTRole, number>;

  const iglMean = iglRatingCount > 0 ? round3(iglRatingSum / iglRatingCount) : 0;
  const nonIglMean = nonIglRatingCount > 0 ? round3(nonIglRatingSum / nonIglRatingCount) : 0;
  const starRoleNonIglMean =
    starNonIglRatingCount > 0 ? round3(starNonIglRatingSum / starNonIglRatingCount) : 0;
  const starMinusIglDiff = round3(starRoleNonIglMean - iglMean);

  const top20RateActiveT1Pct = pct(top20Count, activeT1Seasons);
  const top10RateActiveT1Pct = pct(top10Count, activeT1Seasons);
  const top1RateActiveT1Pct = pct(top1Count, activeT1Seasons);
  const sub100Top20RateOfSub100Pct = pct(sub100Top20Count, sub100ActiveT1Seasons);
  const sub100ShareOfTop20Pct = pct(sub100Top20Count, top20Count);

  const careersWithMajorTitlePct = pct(careersWithMajorTitle, validRuns);
  const avgRetirementAgeNon2027 =
    non2027SampleCount > 0 ? round2(retirementAgeNon2027Sum / non2027SampleCount) : 0;

  const abruptCount =
    (retirementReasonCounts.abrupt_switch_game ?? 0) +
    (retirementReasonCounts.abrupt_vac ?? 0) +
    (retirementReasonCounts.abrupt_matchfix ?? 0);
  const abruptEndingTotalPct = pct(abruptCount, validRuns);

  const retirementReasonPct = Object.fromEntries(
    Object.entries(retirementReasonCounts).map(([k, v]) => [k, pct(v, validRuns)]),
  );
  const avgAgeByReason = Object.fromEntries(
    Object.entries(retirementAgeByReason).map(([k, v]) => [
      k,
      v.count > 0 ? round2(v.sum / v.count) : 0,
    ]),
  );

  const ageCurve: AgeBracketStats[] = [...ageBracketAgg.entries()].map(([bracket, agg]) => ({
    bracket,
    seasons: agg.seasons,
    avgAim: agg.seasons > 0 ? round2(agg.aimSum / agg.seasons) : 0,
    avgBasePower: agg.seasons > 0 ? round2(agg.basePowerSum / agg.seasons) : 0,
    avgRating: agg.seasons > 0 ? round3(agg.ratingSum / agg.seasons) : 0,
  }));

  // Regular events = non-career_turn events (plus track career_turn separately; note turn_graceful_retirement is dedicated flow)
  const regularEventTriggers = EVENTS.filter((ev) => ev.category !== 'career_turn').map(
    (ev) => eventTotalTriggers.get(ev.id) ?? 0,
  );
  const regularMedian = median(regularEventTriggers);

  const deadRegularEventIds: string[] = [];
  const overrepresentedRegularEventIds: string[] = [];
  let maxRegularRatio = 0;

  const eventItems: EventStatRow[] = EVENTS.map((ev) => {
    const totalTriggers = eventTotalTriggers.get(ev.id) ?? 0;
    const careersTrig = eventCareersTriggered.get(ev.id) ?? 0;
    const isRegular = ev.category !== 'career_turn';
    const ratio = isRegular && regularMedian > 0 ? round2(totalTriggers / regularMedian) : null;
    if (isRegular) {
      if (totalTriggers === 0) deadRegularEventIds.push(ev.id);
      if (ratio !== null && ratio > maxRegularRatio) maxRegularRatio = ratio;
      if (ratio !== null && ratio > 3.0) overrepresentedRegularEventIds.push(ev.id);
    }
    const isDedicatedRetirementTemplate = ev.choices?.some(
      (c) => c.effects.retireGracefully === true,
    );
    return {
      id: ev.id,
      category: ev.category,
      baseWeight: ev.trigger.baseWeight,
      cooldownPolicy: ev.cooldownPolicy,
      totalTriggers,
      careersTriggered: careersTrig,
      careerTriggerRatePct: pct(careersTrig, validRuns),
      maxTriggersPerCareer: eventMaxPerCareer.get(ev.id) ?? 0,
      ratioToRegularMedian: ratio,
      ...(isDedicatedRetirementTemplate
        ? { note: 'dedicated_retirement_flow' }
        : undefined),
    };
  }).sort((a, b) => b.totalTriggers - a.totalTriggers);

  const deadAchievementIds: string[] = [];
  const outOfBandStandardIds: string[] = [];
  const outOfBandEpicIds: string[] = [];

  const achievementItems: AchievementStatRow[] = ACHIEVEMENTS.map((ach) => {
    const unlockCount = achievementCounts.get(ach.id) ?? 0;
    const rate = pct(unlockCount, validRuns);
    const tier: 'standard' | 'epic_hidden' = EPIC_HIDDEN_ACHIEVEMENT_IDS.has(ach.id)
      ? 'epic_hidden'
      : 'standard';
    if (unlockCount === 0) deadAchievementIds.push(ach.id);
    if (tier === 'standard' && (rate < 2 || rate > 35)) {
      outOfBandStandardIds.push(`${ach.id}(${rate}%)`);
    }
    if (tier === 'epic_hidden' && (rate < 0.3 || rate > 5)) {
      outOfBandEpicIds.push(`${ach.id}(${rate}%)`);
    }
    return {
      id: ach.id,
      name: ach.name,
      scope: ach.scope,
      tier,
      unlockCount,
      unlockRatePct: rate,
    };
  }).sort((a, b) => b.unlockRatePct - a.unlockRatePct);

  const checks: TargetCheck[] = [
    {
      id: 'zero_errors',
      label: '零异常抛错',
      actual: `${errorsCount}`,
      target: '0',
      pass: errorsCount === 0,
    },
    {
      id: 'rating_mean',
      label: '全生涯 Rating 均值',
      actual: careerAvgStats.mean.toFixed(3),
      target: '1.010–1.050',
      pass: careerAvgStats.mean >= 1.01 && careerAvgStats.mean <= 1.05,
    },
    {
      id: 'rating_p95',
      label: '赛事 Rating P95',
      actual: tournamentAllStats.p95.toFixed(3),
      target: '1.200–1.260',
      pass: tournamentAllStats.p95 >= 1.2 && tournamentAllStats.p95 <= 1.26,
    },
    {
      id: 'igl_role_gap',
      label: '明星位(非IGL) - 纯IGL 均分差',
      actual: starMinusIglDiff.toFixed(3),
      target: '0.050–0.080',
      pass: starMinusIglDiff >= 0.05 && starMinusIglDiff <= 0.08,
    },
    {
      id: 'hltv_top20_rate',
      label: '活跃 T1 赛季 TOP20 入选率',
      actual: `${top20RateActiveT1Pct.toFixed(2)}%`,
      target: '12.00%–18.00%',
      pass: top20RateActiveT1Pct >= 12 && top20RateActiveT1Pct <= 18,
    },
    {
      id: 'hltv_top1_rate',
      label: '活跃 T1 赛季 TOP1 入选率',
      actual: `${top1RateActiveT1Pct.toFixed(2)}%`,
      target: '0.50%–1.50%',
      pass: top1RateActiveT1Pct >= 0.5 && top1RateActiveT1Pct <= 1.5,
    },
    {
      id: 'hltv_sub100_rate',
      label: 'Rating < 1.00 进 TOP20 概率',
      actual: `${sub100Top20RateOfSub100Pct.toFixed(2)}% (${sub100Top20Count}/${sub100ActiveT1Seasons}, Top10=${sub100Top10Count})`,
      target: '< 0.50%',
      pass: sub100Top20RateOfSub100Pct < 0.5 && sub100Top10Count === 0,
    },
    {
      id: 'major_champ_career_rate',
      label: '生涯至少 1 座 Major 冠军占比',
      actual: `${careersWithMajorTitlePct.toFixed(2)}%`,
      target: '8.00%–18.00%',
      pass: careersWithMajorTitlePct >= 8 && careersWithMajorTitlePct <= 18,
    },
    {
      id: 'non2027_retire_age',
      label: '非 2027 截断样本平均退役年龄',
      actual: `${avgRetirementAgeNon2027.toFixed(2)} 岁 (n=${non2027SampleCount})`,
      target: '29.00–33.00 岁',
      pass: avgRetirementAgeNon2027 >= 29 && avgRetirementAgeNon2027 <= 33,
    },
    {
      id: 'abrupt_ending_rate',
      label: '抽象结局合计占比',
      actual: `${abruptEndingTotalPct.toFixed(2)}%`,
      target: '1.00%–3.00%',
      pass: abruptEndingTotalPct >= 1 && abruptEndingTotalPct <= 3,
    },
    {
      id: 'regular_event_balance',
      label: '普通事件最大/中位数比 & 零死事件',
      actual: `max=${maxRegularRatio.toFixed(2)}x, dead=${deadRegularEventIds.length}`,
      target: '<= 3.00x & dead = 0',
      pass: maxRegularRatio <= 3.0 && deadRegularEventIds.length === 0,
    },
    {
      id: 'achievement_dead_zero',
      label: '零死成就 (0% 达成)',
      actual: `${deadAchievementIds.length}`,
      target: '0',
      pass: deadAchievementIds.length === 0,
    },
    {
      id: 'achievement_band',
      label: '成就达成率区间 (常规 2-35% / 史诗 0.3-5%)',
      actual: `outStd=${outOfBandStandardIds.length}, outEpic=${outOfBandEpicIds.length}`,
      target: 'outStd=0, outEpic=0',
      pass: outOfBandStandardIds.length === 0 && outOfBandEpicIds.length === 0,
    },
  ];

  return {
    meta: {
      runs: options.runs,
      seed: options.seed,
      durationMs: Date.now() - startedAt,
      errorsCount,
      debutYears,
      modes,
      iglRatioPct: pct(iglCareers, validRuns),
      regions,
    },
    ratings: {
      careerAvg: careerAvgStats,
      tournamentAll: tournamentAllStats,
      t1Events: t1EventsStats,
      playoffStages: playoffStageStats,
      byTRole,
      byCTRole,
      iglMean,
      nonIglMean,
      starRoleNonIglMean,
      starMinusIglDiff,
    },
    hltv: {
      totalSeasons,
      activeT1Seasons,
      anyT1Seasons,
      top20Count,
      top10Count,
      top1Count,
      top20RateActiveT1Pct,
      top10RateActiveT1Pct,
      top1RateActiveT1Pct,
      top20RateAnyT1Pct: pct(top20Count, anyT1Seasons),
      top1RateAnyT1Pct: pct(top1Count, anyT1Seasons),
      careersWithTop20Pct: pct(careersWithTop20, validRuns),
      careersWithTop1Pct: pct(careersWithTop1, validRuns),
      sub100ActiveT1Seasons,
      sub100Top20Count,
      sub100Top10Count,
      sub100Top20RateOfSub100Pct,
      sub100ShareOfTop20Pct,
    },
    tournaments: {
      totalPlayed: totalPlayedTournaments,
      qualifierAttempts,
      qualifierPasses,
      qualifierPassRatePct: pct(qualifierPasses, qualifierAttempts),
      qualifierByTier: {
        MAJOR: {
          ...qualifierByTier.MAJOR,
          passRatePct: pct(qualifierByTier.MAJOR.passes, qualifierByTier.MAJOR.attempts),
        },
        T1: {
          ...qualifierByTier.T1,
          passRatePct: pct(qualifierByTier.T1.passes, qualifierByTier.T1.attempts),
        },
        T2: {
          ...qualifierByTier.T2,
          passRatePct: pct(qualifierByTier.T2.passes, qualifierByTier.T2.attempts),
        },
      },
      careersWithMajorTitlePct,
      careersWithMultiMajorPct: pct(careersWithMultiMajor, validRuns),
      careersWithGrandSlamPct: pct(careersWithGrandSlam, validRuns),
      lod3FinalsTotal,
      careersWithLod3FinalPct: pct(careersWithLod3Final, validRuns),
      lod3FinalWinRatePct: pct(lod3FinalWins, lod3FinalsTotal),
    },
    longevity: {
      avgCareerSeasons: round2(totalCareerSeasons / validRuns),
      avgTeamsPerCareer: round2(totalUniqueTeams / validRuns),
      avgRetirementAgeAll: round2(retirementAgeAllSum / validRuns),
      non2027SampleCount,
      avgRetirementAgeNon2027,
      avgAgeByReason,
      retirementReasonCounts,
      retirementReasonPct,
      abruptEndingTotalPct,
      ageCurve,
    },
    events: {
      regularEventMedianTriggers: round2(regularMedian),
      maxRegularToMedianRatio: round2(maxRegularRatio),
      deadRegularEventIds,
      overrepresentedRegularEventIds,
      items: eventItems,
    },
    achievements: {
      deadAchievementIds,
      outOfBandStandardIds,
      outOfBandEpicIds,
      items: achievementItems,
    },
    checks,
    allChecksPassed: checks.every((c) => c.pass),
  };
}

export function formatMonteCarloMarkdown(report: MonteCarloReport): string {
  const lines: string[] = [];
  lines.push('# CS 职业生涯模拟器 Monte Carlo 数值校准报告');
  lines.push('');
  lines.push(
    `- **模拟样本**：N = ${report.meta.runs} 局（seed = \`${report.meta.seed}\`，耗时 ${report.meta.durationMs} ms，异常数 = ${report.meta.errorsCount}）`,
  );
  lines.push(
    `- **采样分布**：掌舵 ${report.meta.modes.steer} 局 / 转盘 ${report.meta.modes.destiny} 局；IGL 占比 ${report.meta.iglRatioPct.toFixed(2)}%；均匀覆盖 2014–2025 出道年份与 20 组攻防双位置。`,
  );
  lines.push(
    `- **总体门禁**：${report.allChecksPassed ? 'ALL PASS' : 'NEEDS CALIBRATION'} (${report.checks.filter((c) => c.pass).length}/${report.checks.length} 通过)`,
  );
  lines.push('');

  lines.push('## 1. 核心目标参考带对照表 (`docs/V2_SPEC.md` Phase A5)');
  lines.push('');
  lines.push('| 校验项 | 实测值 | 目标参考带 | 状态 |');
  lines.push('| :--- | :--- | :--- | :--- |');
  for (const c of report.checks) {
    lines.push(`| ${c.label} | ${c.actual} | ${c.target} | ${c.pass ? 'PASS' : 'FAIL'} |`);
  }
  lines.push('');

  lines.push('## 2. Rating 分布与位置差异');
  lines.push('');
  lines.push('| 维度 | 样本数 | Mean | P10 | P50 | P90 | P95 | P99 |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  const rRows: Array<[string, PercentileStats]> = [
    ['全生涯均分 (Career Avg)', report.ratings.careerAvg],
    ['全正赛单场 (All Events)', report.ratings.tournamentAll],
    ['T1 / Major 赛事 (T1 Events)', report.ratings.t1Events],
    ['淘汰赛阶段 (Playoff Stages)', report.ratings.playoffStages],
  ];
  for (const [label, s] of rRows) {
    lines.push(
      `| ${label} | ${s.count} | ${s.mean.toFixed(3)} | ${s.p10.toFixed(3)} | ${s.p50.toFixed(3)} | ${s.p90.toFixed(3)} | ${s.p95.toFixed(3)} | ${s.p99.toFixed(3)} |`,
    );
  }
  lines.push('');
  lines.push(
    `- **T 位置均分**：${Object.entries(report.ratings.byTRole).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(' · ')}`,
  );
  lines.push(
    `- **CT 位置均分**：${Object.entries(report.ratings.byCTRole).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(' · ')}`,
  );
  lines.push(
    `- **IGL 差异**：纯 IGL ${report.ratings.iglMean.toFixed(3)} vs 非 IGL ${report.ratings.nonIglMean.toFixed(3)} vs 非 IGL 明星位(AWPer/Trader/Entry) ${report.ratings.starRoleNonIglMean.toFixed(3)}（差值 ${report.ratings.starMinusIglDiff.toFixed(3)}）`,
  );
  lines.push('');

  lines.push('## 3. HLTV 年度 TOP20 评选统计');
  lines.push('');
  lines.push(
    `- 总赛季数：${report.hltv.totalSeasons}；活跃 T1 赛季（N_T1 >= 2）：${report.hltv.activeT1Seasons}（含至少 1 场 T1 赛季：${report.hltv.anyT1Seasons}）`,
  );
  lines.push(
    `- **TOP20 入选率**：活跃 T1 赛季 ${report.hltv.top20RateActiveT1Pct.toFixed(2)}%（${report.hltv.top20Count} 次）；**TOP10**：${report.hltv.top10RateActiveT1Pct.toFixed(2)}%（${report.hltv.top10Count} 次）；**TOP1**：${report.hltv.top1RateActiveT1Pct.toFixed(2)}%（${report.hltv.top1Count} 次）`,
  );
  lines.push(
    `- **生涯覆盖**：至少进 1 次 TOP20 占 ${report.hltv.careersWithTop20Pct.toFixed(2)}%；至少夺 1 次 TOP1 占 ${report.hltv.careersWithTop1Pct.toFixed(2)}%`,
  );
  lines.push(
    `- **防躺冠审查**：Rating < 1.00 活跃 T1 赛季共 ${report.hltv.sub100ActiveT1Seasons} 个，进 TOP20 共 ${report.hltv.sub100Top20Count} 次（${report.hltv.sub100Top20RateOfSub100Pct.toFixed(2)}%），进 TOP10 共 ${report.hltv.sub100Top10Count} 次`,
  );
  lines.push('');

  lines.push('## 4. 赛事晋级、Major 夺冠与 LOD-3 决赛');
  lines.push('');
  const fmtQual = (tier: 'MAJOR' | 'T1' | 'T2') => {
    const q = report.tournaments.qualifierByTier[tier];
    return q.attempts > 0 ? `${q.passRatePct.toFixed(2)}%` : 'N/A (直邀)';
  };
  lines.push(
    `- 预选赛总通过率：${report.tournaments.qualifierPassRatePct.toFixed(2)}%（${report.tournaments.qualifierPasses}/${report.tournaments.qualifierAttempts}）— MAJOR ${fmtQual('MAJOR')} / T1 ${fmtQual('T1')} / T2 ${fmtQual('T2')}`,
  );
  lines.push(
    `- **Major 冠军生涯占比**：>=1 冠 ${report.tournaments.careersWithMajorTitlePct.toFixed(2)}% | >=2 冠 ${report.tournaments.careersWithMultiMajorPct.toFixed(2)}% | >=4 T1/Major 王朝 ${report.tournaments.careersWithGrandSlamPct.toFixed(2)}%`,
  );
  lines.push(
    `- **LOD-3 决赛**：共触发 ${report.tournaments.lod3FinalsTotal} 场，覆盖 ${report.tournaments.careersWithLod3FinalPct.toFixed(2)}% 生涯，决赛胜率 ${report.tournaments.lod3FinalWinRatePct.toFixed(2)}%`,
  );
  lines.push('');

  lines.push('## 5. 转会、退役年龄与年龄衰退曲线');
  lines.push('');
  lines.push(
    `- 平均生涯长度：${report.longevity.avgCareerSeasons.toFixed(2)} 赛季；平均效力战队数：${report.longevity.avgTeamsPerCareer.toFixed(2)} 支`,
  );
  lines.push(
    `- 全样本平均结束年龄：${report.longevity.avgRetirementAgeAll.toFixed(2)} 岁；**非 2027 截断样本平均退役年龄**：${report.longevity.avgRetirementAgeNon2027.toFixed(2)} 岁（n=${report.longevity.non2027SampleCount}）`,
  );
  lines.push(`- **抽象结局合计占比**：${report.longevity.abruptEndingTotalPct.toFixed(2)}%`);
  lines.push('');
  lines.push('| 退役原因 | 局数 | 占比 | 平均年龄 |');
  lines.push('| :--- | ---: | ---: | ---: |');
  for (const [reason, count] of Object.entries(report.longevity.retirementReasonCounts)) {
    lines.push(
      `| ${reason} | ${count} | ${(report.longevity.retirementReasonPct[reason] ?? 0).toFixed(2)}% | ${(report.longevity.avgAgeByReason[reason] ?? 0).toFixed(2)} |`,
    );
  }
  lines.push('');
  lines.push('| 年龄段 | 赛季数 | 平均 Aim | 平均 P_base | 平均 Rating |');
  lines.push('| :--- | ---: | ---: | ---: | ---: |');
  for (const row of report.longevity.ageCurve) {
    lines.push(
      `| ${row.bracket} | ${row.seasons} | ${row.avgAim.toFixed(2)} | ${row.avgBasePower.toFixed(2)} | ${row.avgRating.toFixed(3)} |`,
    );
  }
  lines.push('');

  lines.push('## 6. 随机事件触发频次分布');
  lines.push('');
  lines.push(
    `- 普通事件触发中位数：${report.events.regularEventMedianTriggers} 次；最高/中位数比：${report.events.maxRegularToMedianRatio.toFixed(2)}x；死事件数：${report.events.deadRegularEventIds.length}`,
  );
  lines.push('');
  lines.push('| Event ID | 分类 | 权重 | 冷却 | 总触发 | 单局触发率 | 单局峰值 | 相对中位数 | 备注 |');
  lines.push('| :--- | :--- | ---: | :--- | ---: | ---: | ---: | ---: | :--- |');
  for (const ev of report.events.items) {
    lines.push(
      `| \`${ev.id}\` | ${ev.category} | ${ev.baseWeight} | ${ev.cooldownPolicy} | ${ev.totalTriggers} | ${ev.careerTriggerRatePct.toFixed(2)}% | ${ev.maxTriggersPerCareer} | ${ev.ratioToRegularMedian !== null ? `${ev.ratioToRegularMedian.toFixed(2)}x` : '-'} | ${ev.note ?? ''} |`,
    );
  }
  lines.push('');

  lines.push('## 7. 全成就达成率审计');
  lines.push('');
  lines.push(
    `- 死成就（0%）：${report.achievements.deadAchievementIds.length}；常规越界：${report.achievements.outOfBandStandardIds.length}；史诗越界：${report.achievements.outOfBandEpicIds.length}`,
  );
  lines.push('');
  lines.push('| Achievement ID | 名称 | Scope | 分级 | 解锁局数 | 达成率 |');
  lines.push('| :--- | :--- | :--- | :--- | ---: | ---: |');
  for (const ach of report.achievements.items) {
    lines.push(
      `| \`${ach.id}\` | ${ach.name} | ${ach.scope} | ${ach.tier} | ${ach.unlockCount} | ${ach.unlockRatePct.toFixed(2)}% |`,
    );
  }
  lines.push('');

  return lines.join('\n');
}

function parseCliArgs(argv: readonly string[]): MonteCarloOptions {
  let runs = 5000;
  let seed = 20260501;
  let outDir = 'reports';
  let writeFiles = true;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg.startsWith('--runs=')) {
      runs = Math.max(1, Number.parseInt(arg.slice('--runs='.length), 10) || 5000);
    } else if (arg === '--runs' && argv[i + 1]) {
      runs = Math.max(1, Number.parseInt(argv[i + 1]!, 10) || 5000);
      i += 1;
    } else if (arg.startsWith('--seed=')) {
      seed = Number.parseInt(arg.slice('--seed='.length), 10) || 20260501;
    } else if (arg === '--seed' && argv[i + 1]) {
      seed = Number.parseInt(argv[i + 1]!, 10) || 20260501;
      i += 1;
    } else if (arg.startsWith('--out=')) {
      outDir = arg.slice('--out='.length) || 'reports';
    } else if (arg === '--no-write') {
      writeFiles = false;
    }
  }

  return { runs, seed, outDir, writeFiles };
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const report = runMonteCarloSimulation(options);
  const markdown = formatMonteCarloMarkdown(report);

  if (options.writeFiles) {
    const outPath = resolve(process.cwd(), options.outDir);
    await mkdir(outPath, { recursive: true });
    await writeFile(
      resolve(outPath, 'monte-carlo-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    );
    await writeFile(resolve(outPath, 'monte-carlo-summary.md'), `${markdown}\n`, 'utf8');
  }

  console.log(
    `[sim:balance] N=${report.meta.runs} seed=${report.meta.seed} elapsed=${report.meta.durationMs}ms errors=${report.meta.errorsCount} checks=${report.checks.filter((c) => c.pass).length}/${report.checks.length}`,
  );
  for (const check of report.checks) {
    console.log(
      `  [${check.pass ? 'PASS' : 'FAIL'}] ${check.label}: ${check.actual} (target: ${check.target})`,
    );
  }
  if (report.achievements.outOfBandStandardIds.length > 0) {
    console.log(`  Standard out-of-band: ${report.achievements.outOfBandStandardIds.join(', ')}`);
  }
  if (report.achievements.outOfBandEpicIds.length > 0) {
    console.log(`  Epic out-of-band: ${report.achievements.outOfBandEpicIds.join(', ')}`);
  }
  if (report.events.overrepresentedRegularEventIds.length > 0) {
    console.log(`  Overrepresented events: ${report.events.overrepresentedRegularEventIds.join(', ')}`);
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  main().catch((err) => {
    console.error('[sim:balance] Fatal error:', err);
    process.exitCode = 1;
  });
}
