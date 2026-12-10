import {
  COUNTRIES,
  CT_ROLES,
  ERA_END_YEAR,
  ERA_START_YEAR,
  EVENTS,
  HISTORICAL_EVENTS,
  IGL_MODIFIER,
  REGIONS,
  TALENTS,
  TEAMS,
  T_ROLES,
  getEraByYear,
} from '../data';
import type {
  ActiveLegendStatus,
  AnnualSummaryRecord,
  AttributeKey,
  CTRole,
  CareerSetupInput,
  CareerState,
  CareerStepInput,
  CareerStepResult,
  EraYearConfig,
  GameEventConfig,
  GameMode,
  GapEventLog,
  HistoricalEraEvent,
  ModeConfig,
  PendingCareerDecision,
  Period,
  PlayerAttributes,
  PlayerProfile,
  Region,
  RetirementReason,
  SimDate,
  TRole,
  TalentConfig,
  TalentRarity,
  TeamConfig,
  TeamOffer,
  TeamSnapshot,
  TeamTier,
  TournamentRecord,
  TournamentScheduleItem,
} from '../types';
import {
  calculateMapWinProbability,
  calculateOpponentEffectivePower,
  calculateTeamPower,
  createFinalMatchSession,
  getTeamById,
  getTeamSnapshotForYear,
  resolveConvergedOutcome,
  resolveTournamentFormat,
  simulateLOD1Tournament,
  simulateLOD2Tournament,
  simulateLOD3Prelims,
  stepFinalMatch,
} from './matchEngine';
import { computeEventEffectiveWeight, isEventBlockedByCooldown } from './narrative';
import { type Rng, createStatefulRng, weightedPick } from './prng';
import {
  RATING_MAX,
  RATING_MIN,
  applyAnnualAgeProgression,
  calculateBasePower,
  calculateIglCommsBonus,
  clamp,
  getCTRoleConfig,
  getEffectiveDecayStartAge,
  getTRoleConfig,
  isEnglishNativeCountry,
  rollCs2MetaFit,
  round1,
  round2,
  sampleFormMultiplier,
  sampleStandardNormal,
  sumTalentHook,
  calculatePlayerRating,
  derivePlayerMatchStats,
} from './ratingEngine';

export const SETUP_POINT_BUDGET = 60;
const BASE_ATTRIBUTE_SCORE = 48;
const MAX_CAREER_EVENT_DECISIONS = 5;

const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'aim',
  'sense',
  'clutch',
  'utility',
  'comms',
  'mentality',
];

const TEAM_COUNT_BY_COUNTRY: ReadonlyMap<string, number> = (() => {
  const counts = new Map<string, number>();
  for (const team of TEAMS) {
    counts.set(team.countryCode, (counts.get(team.countryCode) ?? 0) + 1);
  }
  return counts;
})();

const PERIOD_RANK: Record<Period, number> = {
  early: 0,
  mid: 1,
  late: 2,
};

const TALENT_RARITY_WEIGHT: Record<TalentRarity, number> = {
  N: 45,
  R: 32,
  SR: 16,
  SSR: 7,
};

const TIER_RANK: Record<TeamTier, number> = {
  C: 0,
  B: 1,
  A: 2,
  S: 3,
};

const VALID_RETIREMENT_REASONS = new Set<RetirementReason>([
  'graceful_retirement',
  'unemployed',
  'abrupt_vac',
  'abrupt_switch_game',
  'abrupt_matchfix',
  'timeline_cap_2027',
]);

const AUTO_ID_PREFIXES = [
  'k',
  'z',
  'n',
  'm',
  's',
  'v',
  'r',
  'd',
  'x',
  'f',
  'a',
  'j',
] as const;

const AUTO_ID_CORES = [
  'aze',
  'yx',
  'or',
  'ex',
  'en',
  'ik',
  'ov',
  'an',
  'ul',
  'et',
  'is',
  'ar',
] as const;

export function createModeConfig(mode: GameMode, overrides?: Partial<ModeConfig>): ModeConfig {
  const isSteer = mode === 'steer';
  return {
    mode,
    pauseOnCareerDecision: overrides?.pauseOnCareerDecision ?? isSteer,
    pauseOnFinalTactics: overrides?.pauseOnFinalTactics ?? isSteer,
    pauseOnRetirementPrompt: overrides?.pauseOnRetirementPrompt ?? isSteer,
    pauseOnTransferOffer: overrides?.pauseOnTransferOffer ?? isSteer,
  };
}

export function toDateOrder(date: SimDate): number {
  return date.year * 36 + (date.month - 1) * 3 + PERIOD_RANK[date.period];
}

export function compareSimDate(a: SimDate, b: SimDate): number {
  return toDateOrder(a) - toDateOrder(b);
}

export function formatSimDate(date: SimDate): string {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${date.period}`;
}

export function generateRandomPlayerId(rng: Rng): string {
  const prefix = AUTO_ID_PREFIXES[Math.floor(rng() * AUTO_ID_PREFIXES.length)] ?? 'k';
  const core = AUTO_ID_CORES[Math.floor(rng() * AUTO_ID_CORES.length)] ?? 'aze';
  const suffix = rng() < 0.4 ? String(Math.floor(rng() * 90 + 10)) : '';
  return `${prefix}${core}${suffix}`;
}

/**
 * Rolls 3 distinct debut years across historical eras (2014..2025) sorted ascending.
 */
export function rollDebutYearOptions(rng: Rng, count = 3): number[] {
  const maxDebutYear = ERA_END_YEAR - 2; // 2025 so career spans multiple seasons before 2027 cap
  const available: number[] = [];
  for (let y = ERA_START_YEAR; y <= maxDebutYear; y += 1) {
    available.push(y);
  }

  const chosen: number[] = [];
  const target = clamp(count, 1, available.length);

  if (target === 3) {
    // Spread options across the 3 invitation eras (OPEN / PARTNER / VRS-recent)
    const buckets: number[][] = [
      [2014, 2015, 2016, 2017, 2018, 2019],
      [2020, 2021, 2022, 2023],
      [2024, 2025],
    ];
    for (const bucket of buckets) {
      const idx = Math.floor(rng() * bucket.length);
      chosen.push(bucket[clamp(idx, 0, bucket.length - 1)]!);
    }
    return chosen.sort((a, b) => a - b);
  }

  while (chosen.length < target && available.length > 0) {
    const picked = weightedPick(
      available.map((year) => ({ item: year, weight: 10 })),
      rng,
    );
    chosen.push(picked);
    available.splice(available.indexOf(picked), 1);
  }
  return chosen.sort((a, b) => a - b);
}

/**
 * Rolls a deduplicated pool of talents (default 10-pull for steer mode).
 */
export function rollTalentPool(rng: Rng, count = 10): TalentConfig[] {
  const remaining = [...TALENTS];
  const result: TalentConfig[] = [];
  const target = clamp(count, 1, remaining.length);

  while (result.length < target && remaining.length > 0) {
    const picked = weightedPick(
      remaining.map((talent) => ({
        item: talent,
        weight: TALENT_RARITY_WEIGHT[talent.rarity],
      })),
      rng,
    );
    result.push(picked);
    remaining.splice(remaining.indexOf(picked), 1);
  }
  return result;
}

/**
 * Picks up to `count` mutually compatible talents via weighted rarity draw.
 */
export function pickAutoTalents(rng: Rng, count = 3): TalentConfig[] {
  const chosen: TalentConfig[] = [];
  const excluded = new Set<string>();

  while (chosen.length < count) {
    const eligible = TALENTS.filter(
      (talent) => !excluded.has(talent.id) && !chosen.some((c) => c.id === talent.id),
    );
    if (eligible.length === 0) break;

    const picked = weightedPick(
      eligible.map((talent) => ({
        item: talent,
        weight: TALENT_RARITY_WEIGHT[talent.rarity],
      })),
      rng,
    );
    chosen.push(picked);
    for (const ex of picked.exclusiveWith) {
      excluded.add(ex);
    }
  }
  return chosen;
}

export function validateAllocatedPoints(
  allocated: PlayerAttributes,
  budget = SETUP_POINT_BUDGET,
): boolean {
  let sum = 0;
  for (const key of ATTRIBUTE_KEYS) {
    const value = allocated[key];
    if (!Number.isFinite(value) || value < 0) return false;
    sum += value;
  }
  return Math.abs(sum - budget) < 1e-6;
}

function autoAllocatePoints(
  tRole: TRole,
  ctRole: CTRole,
  isIGL: boolean,
  rng: Rng,
  budget = SETUP_POINT_BUDGET,
): PlayerAttributes {
  const tCfg = getTRoleConfig(tRole);
  const ctCfg = getCTRoleConfig(ctRole);

  const weights = ATTRIBUTE_KEYS.map((key) => {
    let w = 0.5 * tCfg.attrWeights[key] + 0.5 * ctCfg.attrWeights[key];
    if (isIGL && (key === 'sense' || key === 'comms')) w += 0.14;
    return { item: key, weight: Math.max(0.05, w) };
  });

  const allocation: PlayerAttributes = {
    aim: 0,
    sense: 0,
    clutch: 0,
    utility: 0,
    comms: 0,
    mentality: 0,
  };

  for (let i = 0; i < budget; i += 1) {
    const key = weightedPick(weights, rng);
    allocation[key] += 1;
  }
  return allocation;
}

function getActiveTeamsForYear(year: number): Array<{ team: TeamConfig; snap: TeamSnapshot }> {
  const active: Array<{ team: TeamConfig; snap: TeamSnapshot }> = [];
  for (const team of TEAMS) {
    const snap = team.snapshots.find((s) => s.years[0] <= year && year <= s.years[1]);
    if (snap) active.push({ team, snap });
  }
  return active;
}

function pickInitialTeam(
  region: Region,
  countryCode: string,
  debutYear: number,
  potential: number,
  rng: Rng,
): string {
  const active = getActiveTeamsForYear(debutYear);
  const regional = active.filter((entry) => entry.team.region === region);
  const pool = regional.length > 0 ? regional : active;

  const candidates = pool.map(({ team, snap }) => {
    let weight = 0;
    if (snap.tier === 'C') weight = 46;
    else if (snap.tier === 'B') weight = 34;
    else if (snap.tier === 'A') weight = potential >= 75 ? 16 : 6;
    else weight = potential >= 90 ? 5 : 1;

    if (team.countryCode === countryCode) weight *= 1.6;
    return { item: team.id, weight };
  });

  return weightedPick(candidates, rng);
}

/**
 * Initializes a career state for either 'steer' or 'destiny' mode through one unified pipeline.
 */
export function createCareer(input: CareerSetupInput): CareerState {
  const statefulRng = createStatefulRng(input.seed);
  const rng = statefulRng.next;
  const modeConfig = createModeConfig(input.mode, input.modeConfig);

  let region: Region;
  let countryCode: string;

  if (input.countryCode) {
    const country = COUNTRIES.find((c) => c.code === input.countryCode);
    if (!country) throw new Error(`Unknown countryCode: ${input.countryCode}`);
    countryCode = country.code;
    region = input.region ?? country.region;
  } else {
    region =
      input.region ??
      weightedPick(
        REGIONS.map((r) => ({ item: r.id, weight: r.countries.length + 4 })),
        rng,
      );
    const regionCfg = REGIONS.find((r) => r.id === region)!;
    countryCode = weightedPick(
      regionCfg.countries.map((c) => ({
        item: c.code,
        weight: 6 + (TEAM_COUNT_BY_COUNTRY.get(c.code) ?? 0) * 4,
      })),
      rng,
    );
  }

  const tRole: TRole =
    input.tRole ??
    weightedPick(
      T_ROLES.map((r) => ({ item: r.id as TRole, weight: 10 })),
      rng,
    );
  const ctRole: CTRole =
    input.ctRole ??
    weightedPick(
      CT_ROLES.map((r) => ({ item: r.id as CTRole, weight: 10 })),
      rng,
    );
  const isIGL = input.isIGL ?? rng() < 0.18;

  const debutYear = clamp(
    input.debutYear ?? rollDebutYearOptions(rng, 1)[0]!,
    ERA_START_YEAR,
    ERA_END_YEAR,
  );
  const debutAge = clamp(
    input.debutAge ??
      weightedPick(
        [
          { item: 17, weight: 8 },
          { item: 18, weight: 12 },
          { item: 19, weight: 13 },
          { item: 20, weight: 13 },
          { item: 21, weight: 12 },
          { item: 22, weight: 11 },
          { item: 23, weight: 10 },
          { item: 24, weight: 9 },
          { item: 25, weight: 7 },
          { item: 26, weight: 5 },
        ],
        rng,
      ),
    16,
    40,
  );

  const talentIds =
    input.talentIds && input.talentIds.length > 0
      ? [...input.talentIds]
      : pickAutoTalents(rng, 3).map((t) => t.id);

  // Hidden attributes (0-100) + talent adjustments
  const potential = Math.round(
    clamp(52 + sampleStandardNormal(rng) * 22 + sumTalentHook(talentIds, 'potentialBonus'), 0, 100),
  );
  const attitude = Math.round(
    clamp(55 + sampleStandardNormal(rng) * 20 + sumTalentHook(talentIds, 'attitudeBonus'), 0, 100),
  );
  const aura = Math.round(
    clamp(50 + sampleStandardNormal(rng) * 22 + sumTalentHook(talentIds, 'auraBonus'), 0, 100),
  );
  const metaFit = debutYear >= 2023 ? rollCs2MetaFit(talentIds, rng) : null;

  let allocation: PlayerAttributes;
  if (input.allocatedPoints) {
    allocation = {
      aim: input.allocatedPoints.aim ?? 0,
      sense: input.allocatedPoints.sense ?? 0,
      clutch: input.allocatedPoints.clutch ?? 0,
      utility: input.allocatedPoints.utility ?? 0,
      comms: input.allocatedPoints.comms ?? 0,
      mentality: input.allocatedPoints.mentality ?? 0,
    };
    if (!validateAllocatedPoints(allocation)) {
      throw new Error(`allocatedPoints must be non-negative and sum to ${SETUP_POINT_BUDGET}`);
    }
  } else {
    allocation = autoAllocatePoints(tRole, ctRole, isIGL, rng, SETUP_POINT_BUDGET);
  }

  const attributes: PlayerAttributes = {
    aim: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.aim + sumTalentHook(talentIds, 'aimBonus'), 25, 95)),
    sense: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.sense + sumTalentHook(talentIds, 'senseBonus'), 25, 95)),
    clutch: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.clutch + sumTalentHook(talentIds, 'clutchBonus'), 25, 95)),
    utility: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.utility + sumTalentHook(talentIds, 'utilityBonus'), 25, 95)),
    comms: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.comms + sumTalentHook(talentIds, 'commsBonus'), 25, 95)),
    mentality: round1(clamp(BASE_ATTRIBUTE_SCORE + allocation.mentality + sumTalentHook(talentIds, 'mentalityBonus'), 25, 95)),
  };

  const player: PlayerProfile = {
    id: input.playerId?.trim() || generateRandomPlayerId(rng),
    realName: input.realName?.trim() || undefined,
    region,
    countryCode,
    tRole,
    ctRole,
    isIGL,
    age: debutAge,
    debutYear,
    attributes,
    peakAttributes: { ...attributes },
    hidden: { potential, attitude, aura, metaFit },
    talentIds,
    languageBarrierCleared: false,
  };

  const currentTeamId =
    input.initialTeamId ?? pickInitialTeam(region, countryCode, debutYear, potential, rng);
  // Validate team exists
  getTeamById(currentTeamId);

  return {
    seed: input.seed,
    rngState: statefulRng.getState(),
    modeConfig,
    status: 'active',
    currentDate: { year: debutYear, month: 1, period: 'early' },
    player,
    currentTeamId,
    benched: false,
    teamHistory: [{ teamId: currentTeamId, fromYear: debutYear, toYear: debutYear }],
    tournaments: [],
    gapEvents: [],
    annualSummaries: [],
    recentRatings: [],
    triggeredEventIds: [],
    eventLastTriggeredYear: {},
    careerDecisionsCount: 0,
    yearsRefusedRetirement: 0,
    seasonsOnCurrentTeam: 0,
    worldlineFlags: [],
    pendingDecision: null,
    activeFinal: null,
    pendingFinalContext: null,
    retirementReason: null,
    activeLegendStatus: null,
  };
}

// ---------------------------------------------------------------------------
// Eligibility, Gap Events, Transfers & Retirement Helpers
// ---------------------------------------------------------------------------

export type TournamentEntryMode = 'ineligible' | 'direct_invite' | 'qualifier';

export function evaluateTournamentEligibility(
  team: TeamConfig,
  teamSnap: TeamSnapshot,
  era: EraYearConfig,
  tournament: TournamentScheduleItem,
  recentAvgRating: number,
): TournamentEntryMode {
  const isInScope =
    tournament.regionScope === team.region ||
    tournament.regionScope === 'GLOBAL' ||
    (tournament.crossRegionInvite && (tournament.tier === 'MAJOR' || tournament.tier === 'T1'));

  if (!isInScope) return 'ineligible';

  const isListed = tournament.participants.includes(team.id);

  let directInvite = false;
  if (era.inviteRule === 'OPEN') {
    if (isListed) directInvite = true;
    else if (tournament.tier === 'T2' && tournament.regionScope === team.region) directInvite = true;
    else if (tournament.tier === 'T1' && teamSnap.basePower >= 82) directInvite = true;
    else if (tournament.tier === 'MAJOR' && teamSnap.basePower >= 84) directInvite = true;
  } else if (era.inviteRule === 'PARTNER') {
    if (tournament.tier === 'MAJOR') {
      // Partner era Majors use RMR qualification except top defending legends
      directInvite = isListed && teamSnap.basePower >= 86;
    } else if (tournament.tier === 'T1') {
      directInvite = isListed || teamSnap.tier === 'S' || (teamSnap.tier === 'A' && teamSnap.basePower >= 83);
    } else {
      directInvite = tournament.regionScope === team.region && (isListed || teamSnap.basePower >= 65);
    }
  } else {
    // VRS Open Era (2025-2027)
    const vrsScore = teamSnap.basePower + (recentAvgRating - 1.0) * 15;
    if (isListed) directInvite = true;
    else if (tournament.tier === 'MAJOR' && vrsScore >= 82) directInvite = true;
    else if (tournament.tier === 'T1' && vrsScore >= 80) directInvite = true;
    else if (tournament.tier === 'T2' && tournament.regionScope === team.region && vrsScore >= 60) {
      directInvite = true;
    }
  }

  if (directInvite) return 'direct_invite';
  return tournament.hasQualifier ? 'qualifier' : 'ineligible';
}

function getRecentAvgRating(recentRatings: readonly number[]): number {
  if (recentRatings.length === 0) return 1.0;
  const sum = recentRatings.reduce((acc, r) => acc + r, 0);
  return sum / recentRatings.length;
}

function findNextPlayableTournament(
  state: CareerState,
  era: EraYearConfig,
): { tournament: TournamentScheduleItem; entryMode: 'direct_invite' | 'qualifier' } | null {
  const team = getTeamById(state.currentTeamId);
  const teamSnap = getTeamSnapshotForYear(state.currentTeamId, era.year);
  const recentAvg = getRecentAvgRating(state.recentRatings);

  for (const tournament of era.schedule) {
    const tDate: SimDate = { year: era.year, month: tournament.month, period: tournament.period };
    if (compareSimDate(tDate, state.currentDate) <= 0) continue;

    const entryMode = evaluateTournamentEligibility(team, teamSnap, era, tournament, recentAvg);
    if (entryMode === 'direct_invite' || entryMode === 'qualifier') {
      return { tournament, entryMode };
    }
  }
  return null;
}

function isEventEligible(
  event: GameEventConfig,
  state: CareerState,
  team: TeamConfig,
  teamSnap: TeamSnapshot,
  recentAvgRating: number,
): boolean {
  // Retirement prompt is driven by dedicated high-tolerance retirement flow.
  if (event.choices?.some((c) => c.effects.retireGracefully === true)) return false;
  if (event.choices?.some((c) => c.effects.clearLanguageBarrier === true)) {
    if (
      !team.isInternational ||
      state.player.languageBarrierCleared ||
      isEnglishNativeCountry(state.player.countryCode)
    ) {
      return false;
    }
  }

  if (
    isEventBlockedByCooldown(event, {
      currentYear: state.currentDate.year,
      triggeredEventIds: state.triggeredEventIds,
      eventLastTriggeredYear: state.eventLastTriggeredYear,
    })
  ) {
    return false;
  }

  if (event.choices && event.choices.length > 0 && state.careerDecisionsCount >= MAX_CAREER_EVENT_DECISIONS) {
    return false;
  }

  const tr = event.trigger;
  if (tr.minYear !== undefined && state.currentDate.year < tr.minYear) return false;
  if (tr.maxYear !== undefined && state.currentDate.year > tr.maxYear) return false;
  if (tr.minAge !== undefined && state.player.age < tr.minAge) return false;
  if (tr.maxAge !== undefined && state.player.age > tr.maxAge) return false;
  if (tr.regions && !tr.regions.includes(state.player.region)) return false;
  if (tr.countries && !tr.countries.includes(state.player.countryCode)) return false;
  if (tr.tRoles && !tr.tRoles.includes(state.player.tRole)) return false;
  if (tr.ctRoles && !tr.ctRoles.includes(state.player.ctRole)) return false;
  if (tr.isIGL !== undefined && state.player.isIGL !== tr.isIGL) return false;
  if (tr.teamTiers && !tr.teamTiers.includes(teamSnap.tier)) return false;
  if (tr.minRating !== undefined && recentAvgRating < tr.minRating) return false;
  if (tr.maxRating !== undefined && recentAvgRating > tr.maxRating) return false;

  return true;
}

function applyEffectsToState(
  state: CareerState,
  effects: Record<string, number | boolean | string> | undefined,
  rng: Rng,
): CareerState {
  if (!effects) return state;

  let player = {
    ...state.player,
    attributes: { ...state.player.attributes },
    peakAttributes: { ...state.player.peakAttributes },
    hidden: { ...state.player.hidden },
  };
  let currentTeamId = state.currentTeamId;
  let benched = state.benched;
  let teamHistory = [...state.teamHistory];
  let seasonsOnCurrentTeam = state.seasonsOnCurrentTeam;
  let worldlineFlags = [...state.worldlineFlags];
  let status = state.status;
  let retirementReason = state.retirementReason;

  for (const [key, val] of Object.entries(effects)) {
    if (typeof val === 'number') {
      if ((ATTRIBUTE_KEYS as readonly string[]).includes(key)) {
        const attrKey = key as AttributeKey;
        player.attributes[attrKey] = round1(clamp(player.attributes[attrKey] + val, 20, 99));
        player.peakAttributes[attrKey] = Math.max(
          player.peakAttributes[attrKey],
          player.attributes[attrKey],
        );
      } else if (key === 'attitude' || key === 'aura' || key === 'potential') {
        player.hidden[key] = Math.round(clamp(player.hidden[key] + val, 0, 100));
      } else if (key === 'metaFitDelta') {
        const currentMeta = player.hidden.metaFit ?? 50;
        player.hidden.metaFit = Math.round(clamp(currentMeta + val, 0, 100));
      }
    } else if (typeof val === 'boolean') {
      if (key === 'setIGL' && val) {
        player = { ...player, isIGL: true };
      } else if (key === 'clearLanguageBarrier' && val) {
        player = { ...player, languageBarrierCleared: true };
      } else if (key === 'retireGracefully' && val) {
        status = 'finished';
        retirementReason = 'graceful_retirement';
      } else if (key === 'benched') {
        benched = val;
      } else if (key === 'transferTierUp' && val) {
        const currentSnap = getTeamSnapshotForYear(currentTeamId, state.currentDate.year);
        const higher = getActiveTeamsForYear(state.currentDate.year).filter(
          (entry) =>
            entry.team.id !== currentTeamId &&
            TIER_RANK[entry.snap.tier] > TIER_RANK[currentSnap.tier],
        );
        if (higher.length > 0) {
          const picked = weightedPick(
            higher.map((entry) => ({
              item: entry.team.id,
              weight: entry.snap.basePower + (entry.team.region === player.region ? 18 : 0),
            })),
            rng,
          );
          currentTeamId = picked;
          benched = false;
          seasonsOnCurrentTeam = 0;
          teamHistory = updateTeamHistory(teamHistory, picked, state.currentDate.year);
        }
      }
    } else if (typeof val === 'string' && key === 'worldlineFlag') {
      if (!worldlineFlags.includes(val)) {
        worldlineFlags = [...worldlineFlags, val];
      }
    } else if (
      typeof val === 'string' &&
      key === 'retirementReason' &&
      VALID_RETIREMENT_REASONS.has(val as RetirementReason)
    ) {
      status = 'finished';
      retirementReason = val as RetirementReason;
    }
  }

  return {
    ...state,
    player,
    currentTeamId,
    benched,
    teamHistory,
    seasonsOnCurrentTeam,
    worldlineFlags,
    status,
    retirementReason,
  };
}

function updateTeamHistory(
  history: readonly { teamId: string; fromYear: number; toYear: number }[],
  teamId: string,
  year: number,
): Array<{ teamId: string; fromYear: number; toYear: number }> {
  const next = history.map((stint) => ({ ...stint }));
  const last = next[next.length - 1];
  if (last && last.teamId === teamId) {
    last.toYear = Math.max(last.toYear, year);
    return next;
  }
  next.push({ teamId, fromYear: year, toYear: year });
  return next;
}

function pickGapEventContext(
  state: CareerState,
  era: EraYearConfig,
  rng: Rng,
  tournamentParticipants?: readonly string[],
): GapEventLog['context'] {
  const teamSnap = getTeamSnapshotForYear(state.currentTeamId, era.year);
  const teammate =
    teamSnap.coreRoster.find((n) => n.toLowerCase() !== state.player.id.toLowerCase()) ??
    teamSnap.coreRoster[0];
  const map = era.activeMapPool[Math.floor(rng() * era.activeMapPool.length)]!;

  const participantOpps = (tournamentParticipants ?? []).filter((id) => id !== state.currentTeamId);
  const oppPool =
    participantOpps.length > 0
      ? participantOpps
      : getActiveTeamsForYear(era.year)
          .filter((entry) => entry.team.id !== state.currentTeamId)
          .map((entry) => entry.team.id);
  const oppTeamId =
    oppPool.length > 0 ? oppPool[Math.floor(rng() * oppPool.length)] : undefined;

  return {
    teamId: state.currentTeamId,
    oppTeamId,
    map,
    teammate,
    rating: round2(getRecentAvgRating(state.recentRatings)),
  };
}

function isHistoricalEventInWindow(
  eventDate: SimDate,
  prevDate: SimDate,
  targetDate: SimDate,
): boolean {
  if (eventDate.year !== targetDate.year) return false;
  if (compareSimDate(eventDate, targetDate) > 0) return false;
  if (compareSimDate(eventDate, prevDate) > 0) return true;
  // Include Jan-early historical events at the initial start-of-year cursor.
  return (
    prevDate.month === 1 &&
    prevDate.period === 'early' &&
    compareSimDate(eventDate, prevDate) === 0
  );
}

function processHistoricalEventsInWindow(
  state: CareerState,
  era: EraYearConfig,
  prevDate: SimDate,
  targetDate: SimDate,
  historicalCatalog: readonly HistoricalEraEvent[] | undefined,
  tournamentParticipants: readonly string[] | undefined,
  rng: Rng,
): { state: CareerState; gapEvents: GapEventLog[]; pausedDecision: PendingCareerDecision | null } {
  const catalog = historicalCatalog ?? HISTORICAL_EVENTS;
  if (catalog.length === 0) {
    return { state, gapEvents: [], pausedDecision: null };
  }

  const dueEvents = catalog
    .filter((ev) => {
      if (state.triggeredEventIds.includes(ev.id)) return false;
      const evDate: SimDate = { year: ev.year, month: ev.month, period: ev.period };
      return isHistoricalEventInWindow(evDate, prevDate, targetDate);
    })
    .sort((a, b) =>
      compareSimDate(
        { year: a.year, month: a.month, period: a.period },
        { year: b.year, month: b.month, period: b.period },
      ),
    );

  if (dueEvents.length === 0) {
    return { state, gapEvents: [], pausedDecision: null };
  }

  let nextState = state;
  const generated: GapEventLog[] = [];

  for (const ev of dueEvents) {
    const evDate: SimDate = { year: ev.year, month: ev.month, period: ev.period };
    const triggeredEventIds = nextState.triggeredEventIds.includes(ev.id)
      ? nextState.triggeredEventIds
      : [...nextState.triggeredEventIds, ev.id];
    const eventLastTriggeredYear = {
      ...nextState.eventLastTriggeredYear,
      [ev.id]: ev.year,
    };
    nextState = { ...nextState, triggeredEventIds, eventLastTriggeredYear };

    const isInvolved =
      ev.scope === 'era_global' ||
      (ev.scope === 'team_specific' &&
        Boolean(ev.targetTeamIds?.includes(nextState.currentTeamId)));

    if (isInvolved && ev.involvedChoices.length > 0) {
      if (nextState.modeConfig.pauseOnCareerDecision) {
        const promptTitle = ev.involvedPrompt.startsWith(ev.title)
          ? ev.involvedPrompt
          : `${ev.title}：${ev.involvedPrompt}`;
        const decision: PendingCareerDecision = {
          id: `historical_${ev.id}_${ev.year}_${ev.month}`,
          kind: 'career_event',
          date: evDate,
          title: promptTitle,
          eventId: ev.id,
          historicalEvent: ev,
          options: ev.involvedChoices.map((choice) => ({
            id: choice.id,
            label: choice.label,
            autoWeight: choice.autoWeight,
          })),
        };
        return {
          state: nextState,
          gapEvents: generated,
          pausedDecision: decision,
        };
      }

      const chosen = weightedPick(
        ev.involvedChoices.map((choice) => ({ item: choice, weight: choice.autoWeight })),
        rng,
      );
      const eventContext = pickGapEventContext(nextState, era, rng, tournamentParticipants);
      nextState = applyEffectsToState(nextState, chosen.effects, rng);
      generated.push({
        date: evDate,
        eventId: ev.id,
        choiceId: chosen.id,
        effectsApplied: { ...chosen.effects },
        context: eventContext,
        historical: {
          mode: 'involved',
          title: ev.title,
          text: chosen.resultText,
          scope: ev.scope,
          sourceUrl: ev.sourceUrl,
        },
      });

      if (nextState.status === 'finished') {
        nextState = {
          ...nextState,
          currentDate:
            compareSimDate(evDate, nextState.currentDate) > 0 ? evDate : nextState.currentDate,
        };
        return { state: nextState, gapEvents: generated, pausedDecision: null };
      }
    } else {
      const eventContext = pickGapEventContext(nextState, era, rng, tournamentParticipants);
      generated.push({
        date: evDate,
        eventId: ev.id,
        effectsApplied: {},
        context: eventContext,
        historical: {
          mode: 'observer',
          title: ev.title,
          text: ev.observerNewsText,
          scope: ev.scope,
          sourceUrl: ev.sourceUrl,
        },
      });
    }
  }

  return { state: nextState, gapEvents: generated, pausedDecision: null };
}

function rollGapEventsForJump(
  state: CareerState,
  era: EraYearConfig,
  targetDate: SimDate,
  tournamentParticipants: readonly string[],
  localHistoryCounts: Readonly<Record<string, number>> | undefined,
  rng: Rng,
): { state: CareerState; gapEvents: GapEventLog[]; pausedDecision: PendingCareerDecision | null } {
  const desiredCount = weightedPick(
    [
      { item: 0, weight: 35 },
      { item: 1, weight: 45 },
      { item: 2, weight: 20 },
    ],
    rng,
  );

  let nextState = state;
  const generated: GapEventLog[] = [];

  for (let i = 0; i < desiredCount; i += 1) {
    const team = getTeamById(nextState.currentTeamId);
    const teamSnap = getTeamSnapshotForYear(nextState.currentTeamId, era.year);
    const recentAvg = getRecentAvgRating(nextState.recentRatings);

    const eligible = EVENTS.filter((ev) => isEventEligible(ev, nextState, team, teamSnap, recentAvg));
    if (eligible.length === 0) break;

    const picked = weightedPick(
      eligible.map((ev) => ({
        item: ev,
        weight: computeEventEffectiveWeight(ev, localHistoryCounts),
      })),
      rng,
    );

    // Track cooldown immediately
    const triggeredEventIds = nextState.triggeredEventIds.includes(picked.id)
      ? nextState.triggeredEventIds
      : [...nextState.triggeredEventIds, picked.id];
    const eventLastTriggeredYear = {
      ...nextState.eventLastTriggeredYear,
      [picked.id]: targetDate.year,
    };
    nextState = { ...nextState, triggeredEventIds, eventLastTriggeredYear };

    if (picked.choices && picked.choices.length > 0) {
      if (nextState.modeConfig.pauseOnCareerDecision) {
        const decision: PendingCareerDecision = {
          id: `event_${picked.id}_${targetDate.year}_${targetDate.month}`,
          kind: 'career_event',
          date: targetDate,
          title: picked.textTemplate,
          eventId: picked.id,
          event: picked,
          options: picked.choices.map((choice) => ({
            id: choice.id,
            label: choice.label,
            autoWeight: choice.autoWeight,
          })),
        };
        return {
          state: { ...nextState, careerDecisionsCount: nextState.careerDecisionsCount + 1 },
          gapEvents: generated,
          pausedDecision: decision,
        };
      }

      const chosen = weightedPick(
        picked.choices.map((choice) => ({ item: choice, weight: choice.autoWeight })),
        rng,
      );
      const eventContext = pickGapEventContext(nextState, era, rng, tournamentParticipants);
      nextState = applyEffectsToState(nextState, chosen.effects, rng);
      nextState = { ...nextState, careerDecisionsCount: nextState.careerDecisionsCount + 1 };
      generated.push({
        date: targetDate,
        eventId: picked.id,
        choiceId: chosen.id,
        effectsApplied: { ...chosen.effects },
        context: eventContext,
      });
    } else {
      const eventContext = pickGapEventContext(nextState, era, rng, tournamentParticipants);
      nextState = applyEffectsToState(nextState, picked.effects, rng);
      generated.push({
        date: targetDate,
        eventId: picked.id,
        effectsApplied: { ...(picked.effects ?? {}) },
        context: eventContext,
      });
    }
  }

  return { state: nextState, gapEvents: generated, pausedDecision: null };
}

function buildAnnualSummary(state: CareerState, year: number): AnnualSummaryRecord {
  const era = getEraByYear(year)!;
  const yearTournaments = state.tournaments.filter(
    (t) => t.year === year && t.placement !== 'QualifierFailed',
  );
  const t1Tournaments = yearTournaments.filter((t) => t.tier === 'MAJOR' || t.tier === 'T1');

  const avgRating =
    yearTournaments.length > 0
      ? round2(
          yearTournaments.reduce((acc, t) => acc + t.playerStats.rating, 0) / yearTournaments.length,
        )
      : round2(getRecentAvgRating(state.recentRatings));

  const avgT1Rating =
    t1Tournaments.length > 0
      ? round2(
          t1Tournaments.reduce((acc, t) => acc + t.playerStats.rating, 0) / t1Tournaments.length,
        )
      : avgRating;

  return {
    year,
    age: state.player.age,
    teamId: state.currentTeamId,
    gameVersion: era.gameVersion,
    inviteRule: era.inviteRule,
    tournamentsPlayed: yearTournaments.length,
    t1TournamentsPlayed: t1Tournaments.length,
    avgRating,
    avgT1Rating,
    titles: yearTournaments.filter((t) => t.placement === '1st').length,
    majorTitles: yearTournaments.filter((t) => t.tier === 'MAJOR' && t.placement === '1st').length,
    mvpCount: yearTournaments.filter((t) => t.wonMvp).length,
    evpCount: yearTournaments.filter((t) => t.wonEvp).length,
  };
}

/**
 * Generates weighted renewal and transfer offers based on P_base, rating, age, IGL grace, and aura.
 * Can legitimately return an empty array for aging/declining players, triggering forced unemployment retirement.
 */
export function generateTransferOffers(
  state: CareerState,
  targetYear: number,
  prevAvgRating: number,
  rng: Rng,
): { retained: boolean; offers: TeamOffer[] } {
  const { player } = state;
  const pBase = calculateBasePower(player);
  const decayAge = getEffectiveDecayStartAge(player);
  const graceYears =
    (player.isIGL ? IGL_MODIFIER.retirementGraceYears : 0) +
    Math.round(sumTalentHook(player.talentIds, 'retirementGraceDelta'));
  const effectiveAgeOver = Math.max(0, player.age - (decayAge + graceYears));

  const offerTalentBonus = sumTalentHook(player.talentIds, 'offerWeightBonus');
  const marketScore =
    pBase * 0.5 +
    prevAvgRating * 42 +
    player.hidden.aura * 0.14 +
    (player.isIGL ? 9 : 0) +
    offerTalentBonus * 35 -
    effectiveAgeOver * 6.5 -
    state.yearsRefusedRetirement * 8 -
    (state.benched ? 12 : 0);

  const activeTeams = getActiveTeamsForYear(targetYear);
  const currentActive = activeTeams.find((entry) => entry.team.id === state.currentTeamId);

  let retained = false;
  const offers: TeamOffer[] = [];

  if (currentActive) {
    const retentionThreshold = currentActive.snap.basePower * 0.9;
    const retentionProb = clamp(
      0.66 + (marketScore - retentionThreshold) * 0.025 - state.yearsRefusedRetirement * 0.2,
      0.05,
      0.95,
    );
    retained = rng() < retentionProb;
    if (retained) {
      const loyaltyBonus =
        (currentActive.snap.tier === 'S' || currentActive.snap.tier === 'A' ? 92 : 56) +
        Math.min(4, state.seasonsOnCurrentTeam) * 14;
      offers.push({
        teamId: currentActive.team.id,
        teamName: currentActive.team.name,
        tier: currentActive.snap.tier,
        region: currentActive.team.region,
        isInternational: currentActive.team.isInternational,
        basePower: currentActive.snap.basePower,
        isRenewal: true,
        weight: Math.max(25, loyaltyBonus + (player.hidden.aura - 50) * 0.25),
      });
    }
  }

  // Filter external candidate clubs matching player's market value
  const externalCandidates = activeTeams
    .filter((entry) => entry.team.id !== state.currentTeamId)
    .map(({ team, snap }) => {
      const minScoreNeeded =
        snap.tier === 'S'
          ? 79
          : snap.tier === 'A'
            ? 69
            : snap.tier === 'B'
              ? 55
              : 38;

      if (marketScore < minScoreNeeded) {
        return null;
      }

      const fitDelta = marketScore - minScoreNeeded;
      let weight = Math.max(2, 6 + fitDelta * 0.5);
      if (team.region === player.region) weight *= 1.65;
      if (team.countryCode === player.countryCode) weight *= 1.25;
      if (team.isInternational && player.attributes.comms < 55) {
        weight *= 0.65;
      } else if (team.isInternational && marketScore >= 76) {
        weight *= snap.tier === 'S' ? 2.3 : 1.65;
      }

      // Declining veterans who refuse retirement drift toward tier C/B streamer/mix teams
      if (state.yearsRefusedRetirement >= 1 && snap.tier === 'C') {
        weight *= 2.2;
      }

      return {
        team,
        snap,
        weight,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // Number of external offers depends on marketScore (can be 0 if declining hard)
  const offerCountWeights =
    marketScore < 44
      ? [
          { item: 0, weight: 84 },
          { item: 1, weight: 16 },
        ]
      : marketScore < 60
        ? [
            { item: 0, weight: 45 },
            { item: 1, weight: 40 },
            { item: 2, weight: 15 },
          ]
        : [
            { item: 0, weight: retained ? 35 : 0 },
            { item: 1, weight: 42 },
            { item: 2, weight: 23 },
          ];

  const desiredExternal = Math.min(
    externalCandidates.length,
    weightedPick(offerCountWeights, rng),
  );

  const pool = [...externalCandidates];
  for (let i = 0; i < desiredExternal && pool.length > 0; i += 1) {
    const picked = weightedPick(
      pool.map((c) => ({ item: c, weight: c.weight })),
      rng,
    );
    offers.push({
      teamId: picked.team.id,
      teamName: picked.team.name,
      tier: picked.snap.tier,
      region: picked.team.region,
      isInternational: picked.team.isInternational,
      basePower: picked.snap.basePower,
      isRenewal: false,
      weight: round1(picked.weight),
    });
    pool.splice(pool.indexOf(picked), 1);
  }

  return { retained, offers };
}

function finalizeTransferResolution(
  state: CareerState,
  nextYear: number,
  prevAvgRating: number,
  rng: Rng,
): { state: CareerState; pausedDecision: PendingCareerDecision | null } {
  const { retained, offers } = generateTransferOffers(state, nextYear, prevAvgRating, rng);

  if (!retained && offers.length === 0) {
    return {
      state: {
        ...state,
        status: 'finished',
        retirementReason: 'unemployed',
      },
      pausedDecision: null,
    };
  }

  // Decide whether to pause in steer mode for meaningful transfer choice
  const hasExternalUpgradeOrChoice =
    offers.length >= 2 && (offers.some((o) => !o.isRenewal) || !retained);

  if (state.modeConfig.pauseOnTransferOffer && hasExternalUpgradeOrChoice) {
    const decision: PendingCareerDecision = {
      id: `transfer_${nextYear}`,
      kind: 'transfer',
      date: state.currentDate,
      title: retained ? '休赛期转会报价：选择留队或加盟新东家' : '合同到期成为自由人：选择新东家',
      offers,
      options: offers.map((offer) => ({
        id: offer.teamId,
        label: offer.isRenewal
          ? `续约留在 ${offer.teamName} (${offer.tier} 级)`
          : `加盟 ${offer.teamName} (${offer.tier} 级 / ${offer.region})`,
        autoWeight: offer.weight,
        meta: { isRenewal: offer.isRenewal, tier: offer.tier },
      })),
    };
    return { state, pausedDecision: decision };
  }

  // Auto-resolve via weighted pick
  const chosenOffer = weightedPick(
    offers.map((offer) => ({ item: offer, weight: offer.weight })),
    rng,
  );
  const stayed = chosenOffer.teamId === state.currentTeamId;
  const benched =
    stayed && state.yearsRefusedRetirement >= 1 && prevAvgRating < 0.94 && rng() < 0.45;

  return {
    state: {
      ...state,
      currentTeamId: chosenOffer.teamId,
      benched,
      seasonsOnCurrentTeam: stayed ? state.seasonsOnCurrentTeam + 1 : 0,
      teamHistory: updateTeamHistory(state.teamHistory, chosenOffer.teamId, nextYear),
    },
    pausedDecision: null,
  };
}

function maybeRollAbruptEnding(state: CareerState, rng: Rng): RetirementReason | null {
  if (state.player.age < 19 || state.annualSummaries.length < 1 || state.tournaments.length < 4) {
    return null;
  }
  const prob = state.player.hidden.attitude < 25 ? 0.0009 : 0.0004;
  if (rng() >= prob) return null;

  return weightedPick<RetirementReason>(
    [
      { item: 'abrupt_switch_game', weight: 55 },
      { item: 'abrupt_vac', weight: 30 },
      { item: 'abrupt_matchfix', weight: 15 },
    ],
    rng,
  );
}

function computeActiveLegendStatus(state: CareerState): ActiveLegendStatus {
  const majorTitles = state.tournaments.filter(
    (t) => t.tier === 'MAJOR' && t.placement === '1st',
  ).length;
  const t1Titles = state.tournaments.filter(
    (t) => (t.tier === 'MAJOR' || t.tier === 'T1') && t.placement === '1st',
  ).length;
  const recentAvg = getRecentAvgRating(state.recentRatings);
  const snap = getTeamSnapshotForYear(state.currentTeamId, ERA_END_YEAR);

  if (majorTitles >= 1 || t1Titles >= 2 || (recentAvg >= 1.12 && snap.tier === 'S') || recentAvg >= 1.16) {
    return 'active_legend';
  }
  return 'rising_prospect';
}

function pushRecentRating(ratings: readonly number[], nextRating: number): number[] {
  const next = [...ratings, nextRating];
  return next.length > 8 ? next.slice(next.length - 8) : next;
}

// ---------------------------------------------------------------------------
// Core Unified State Machine Step Function
// ---------------------------------------------------------------------------

/**
 * Advances the career state machine by one meaningful node (event-driven time jump,
 * final match progression, annual transition, or decision resolution).
 * Never ticks through empty date periods.
 */
export function stepCareer(
  inputState: CareerState,
  stepInput: CareerStepInput = {},
  externalRng?: Rng,
): CareerStepResult {
  if (inputState.status === 'finished') {
    return { state: inputState, kind: 'career_finished', gapEvents: [] };
  }

  const statefulRng = createStatefulRng(inputState.rngState);
  const rng: Rng = externalRng ?? statefulRng.next;
  const commit = (s: CareerState): CareerState => ({
    ...s,
    rngState: externalRng ? s.rngState : statefulRng.getState(),
  });

  // 1. Resolve pending career decision (career_event / retirement / transfer)
  if (inputState.pendingDecision) {
    const pending = inputState.pendingDecision;
    let choiceId = stepInput.decisionChoiceId;

    if (!choiceId) {
      const shouldPause =
        (pending.kind === 'career_event' && inputState.modeConfig.pauseOnCareerDecision) ||
        (pending.kind === 'retirement' && inputState.modeConfig.pauseOnRetirementPrompt) ||
        (pending.kind === 'transfer' && inputState.modeConfig.pauseOnTransferOffer);

      if (shouldPause) {
        return { state: inputState, kind: 'decision_required', gapEvents: [] };
      }

      choiceId = weightedPick(
        pending.options.map((o) => ({ item: o.id, weight: o.autoWeight })),
        rng,
      );
    }

    const validOption = pending.options.find((o) => o.id === choiceId);
    if (!validOption) {
      throw new Error(`Invalid decisionChoiceId "${choiceId}" for decision "${pending.id}"`);
    }

    let nextState: CareerState = { ...inputState, pendingDecision: null };

    if (pending.kind === 'career_event' && pending.historicalEvent) {
      const histEvent = pending.historicalEvent;
      const choice = histEvent.involvedChoices.find((c) => c.id === choiceId);
      const resolvedGapLogs: GapEventLog[] = [];
      if (choice) {
        const era = getEraByYear(pending.date.year) ?? getEraByYear(nextState.currentDate.year);
        const eventContext = era
          ? pickGapEventContext(nextState, era, rng)
          : {
              teamId: nextState.currentTeamId,
              rating: round2(getRecentAvgRating(nextState.recentRatings)),
            };
        nextState = applyEffectsToState(nextState, choice.effects, rng);

        const logEntry: GapEventLog = {
          date: pending.date,
          eventId: histEvent.id,
          choiceId: choice.id,
          effectsApplied: { ...choice.effects },
          context: eventContext,
          historical: {
            mode: 'involved',
            title: histEvent.title,
            text: choice.resultText,
            scope: histEvent.scope,
            sourceUrl: histEvent.sourceUrl,
          },
        };
        resolvedGapLogs.push(logEntry);
        nextState = {
          ...nextState,
          currentDate:
            nextState.status === 'finished' &&
            compareSimDate(pending.date, nextState.currentDate) > 0
              ? pending.date
              : nextState.currentDate,
          gapEvents: [...nextState.gapEvents, logEntry],
        };
      }
      return {
        state: commit(nextState),
        kind: nextState.status === 'finished' ? 'career_finished' : 'decision_resolved',
        gapEvents: resolvedGapLogs,
        resolvedDecision: { id: pending.id, kind: pending.kind, choiceId },
      };
    }

    if (pending.kind === 'career_event' && pending.event?.choices) {
      const choice = pending.event.choices.find((c) => c.id === choiceId);
      const resolvedGapLogs: GapEventLog[] = [];
      if (choice) {
        const era = getEraByYear(pending.date.year) ?? getEraByYear(nextState.currentDate.year);
        const eventContext = era
          ? pickGapEventContext(nextState, era, rng)
          : {
              teamId: nextState.currentTeamId,
              rating: round2(getRecentAvgRating(nextState.recentRatings)),
            };
        nextState = applyEffectsToState(nextState, choice.effects, rng);

        let logDate = pending.date;
        if (nextState.currentTeamId !== inputState.currentTeamId && era) {
          const relocated = findNextPlayableTournament(nextState, era);
          if (relocated) {
            const relocatedDate: SimDate = {
              year: era.year,
              month: relocated.tournament.month,
              period: relocated.tournament.period,
            };
            if (compareSimDate(relocatedDate, pending.date) < 0) {
              logDate = inputState.currentDate;
            }
          }
        }

        const logEntry: GapEventLog = {
          date: logDate,
          eventId: pending.event.id,
          choiceId: choice.id,
          effectsApplied: { ...choice.effects },
          context: eventContext,
        };
        resolvedGapLogs.push(logEntry);
        nextState = { ...nextState, gapEvents: [...nextState.gapEvents, logEntry] };
      }
      return {
        state: commit(nextState),
        kind: nextState.status === 'finished' ? 'career_finished' : 'decision_resolved',
        gapEvents: resolvedGapLogs,
        resolvedDecision: { id: pending.id, kind: pending.kind, choiceId },
      };
    }

    if (pending.kind === 'retirement') {
      if (choiceId === 'retire_now') {
        nextState = {
          ...nextState,
          status: 'finished',
          retirementReason: 'graceful_retirement',
        };
        return {
          state: commit(nextState),
          kind: 'career_finished',
          gapEvents: [],
          resolvedDecision: { id: pending.id, kind: pending.kind, choiceId },
        };
      }

      // Player chose to keep grinding ("赖着不走") -> now resolve transfer window for this new year
      nextState = {
        ...nextState,
        yearsRefusedRetirement: nextState.yearsRefusedRetirement + 1,
      };
      const prevSummary = nextState.annualSummaries[nextState.annualSummaries.length - 1];
      const prevAvg = prevSummary?.avgRating ?? getRecentAvgRating(nextState.recentRatings);
      const transferOutcome = finalizeTransferResolution(
        nextState,
        nextState.currentDate.year,
        prevAvg,
        rng,
      );
      nextState = {
        ...transferOutcome.state,
        pendingDecision: transferOutcome.pausedDecision,
      };
      return {
        state: commit(nextState),
        kind:
          nextState.status === 'finished'
            ? 'career_finished'
            : transferOutcome.pausedDecision
              ? 'decision_required'
              : 'decision_resolved',
        gapEvents: [],
        resolvedDecision: { id: pending.id, kind: pending.kind, choiceId },
      };
    }

    if (pending.kind === 'transfer') {
      const stayed = choiceId === nextState.currentTeamId;
      const year = nextState.currentDate.year;
      const prevSummary = nextState.annualSummaries[nextState.annualSummaries.length - 1];
      const prevAvg = prevSummary?.avgRating ?? getRecentAvgRating(nextState.recentRatings);
      const benched =
        stayed && nextState.yearsRefusedRetirement >= 1 && prevAvg < 0.94 && rng() < 0.45;
      nextState = {
        ...nextState,
        currentTeamId: choiceId,
        benched,
        seasonsOnCurrentTeam: stayed ? nextState.seasonsOnCurrentTeam + 1 : 0,
        teamHistory: updateTeamHistory(nextState.teamHistory, choiceId, year),
      };
      return {
        state: commit(nextState),
        kind: 'decision_resolved',
        gapEvents: [],
        resolvedDecision: { id: pending.id, kind: pending.kind, choiceId },
      };
    }
  }

  // 2. Progress an active LOD-3 Final match
  if (inputState.activeFinal && inputState.pendingFinalContext) {
    const progressed = stepFinalMatch(
      inputState.activeFinal,
      { player: inputState.player, modeConfig: inputState.modeConfig },
      rng,
      stepInput.tacticalChoiceId,
    );

    if (progressed.status !== 'completed') {
      return {
        state: commit({ ...inputState, activeFinal: progressed }),
        kind: 'final_progressed',
        gapEvents: [],
      };
    }

    // Final match finished -> assemble complete TournamentRecord
    const finalCtx = inputState.pendingFinalContext;
    const era = getEraByYear(finalCtx.year)!;
    const tournament = era.schedule.find((t) => t.id === finalCtx.tournamentId)!;
    const playerFinalLine = progressed.allMapsStats.find((line) => line.isPlayer)!;
    const wonFinal = progressed.winnerTeamId === inputState.currentTeamId;

    const finalMapRatings = progressed.completedMaps.map((m) => {
      const line = m.playerStats.find((l) => l.isPlayer);
      return { map: m.map, rating: line?.rating ?? playerFinalLine.rating };
    });

    const finalStageResult = {
      stage: 'Final',
      opponentTeamId: progressed.teamBId,
      won: wonFinal,
      scoreFor: progressed.seriesScoreA,
      scoreAgainst: progressed.seriesScoreB,
      playerStats: {
        kills: playerFinalLine.kills,
        deaths: playerFinalLine.deaths,
        kpr: playerFinalLine.kpr,
        surviving: playerFinalLine.surviving,
        adr: playerFinalLine.adr,
        multiKills: playerFinalLine.multiKills,
        kast: playerFinalLine.kast,
        roundSwing: playerFinalLine.roundSwing,
        rating: playerFinalLine.rating,
        formTier: playerFinalLine.formTier,
        formBranch: playerFinalLine.formBranch,
      },
    };

    const wonMvp = progressed.mvpPlayerId === inputState.player.id;
    const wonEvp = !wonMvp && playerFinalLine.rating >= 1.12;

    const record: TournamentRecord = {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      year: era.year,
      month: tournament.month,
      period: tournament.period,
      tier: tournament.tier,
      format: resolveTournamentFormat(tournament, era.year),
      lodLevel: 3,
      finalFormat: tournament.finalFormat,
      teamId: inputState.currentTeamId,
      qualifiedViaQualifier: finalCtx.qualifiedViaQualifier,
      placement: wonFinal ? '1st' : '2nd',
      championId: progressed.winnerTeamId ?? progressed.teamBId,
      finalists: [inputState.currentTeamId, progressed.teamBId],
      opponentTeamId: progressed.teamBId,
      stagesPlayed: [...finalCtx.stagesPlayed, finalStageResult],
      playerStats: finalStageResult.playerStats,
      finalMatch: progressed,
      wonMvp,
      wonEvp,
      mapRatings: [...finalCtx.prelimMapRatings, ...finalMapRatings],
    };

    const nextState: CareerState = {
      ...inputState,
      activeFinal: null,
      pendingFinalContext: null,
      tournaments: [...inputState.tournaments, record],
      recentRatings: pushRecentRating(inputState.recentRatings, record.playerStats.rating),
    };

    return {
      state: commit(nextState),
      kind: 'final_completed',
      gapEvents: [],
      tournament: record,
    };
  }

  // 3. Event-driven time jump: scan for next playable tournament in current year
  const currentYear = inputState.currentDate.year;
  const currentEra = getEraByYear(currentYear);
  if (!currentEra) {
    return {
      state: commit({
        ...inputState,
        status: 'finished',
        retirementReason: 'timeline_cap_2027',
        activeLegendStatus: computeActiveLegendStatus(inputState),
      }),
      kind: 'career_finished',
      gapEvents: [],
    };
  }

  const nextCandidate = findNextPlayableTournament(inputState, currentEra);

  // 4. No more playable tournaments this year -> scan remaining year-end historical events then Annual Review / 2027 Cap
  if (!nextCandidate) {
    const yearEndDate: SimDate = { year: currentYear, month: 12, period: 'late' };
    const histScan = processHistoricalEventsInWindow(
      inputState,
      currentEra,
      inputState.currentDate,
      yearEndDate,
      stepInput.historicalEvents,
      undefined,
      rng,
    );
    if (histScan.pausedDecision) {
      const pausedState: CareerState = {
        ...histScan.state,
        gapEvents: [...histScan.state.gapEvents, ...histScan.gapEvents],
        pendingDecision: histScan.pausedDecision,
      };
      return {
        state: commit(pausedState),
        kind: 'decision_required',
        gapEvents: histScan.gapEvents,
      };
    }

    const yearEndState: CareerState = {
      ...histScan.state,
      gapEvents: [...histScan.state.gapEvents, ...histScan.gapEvents],
    };
    if (yearEndState.status === 'finished') {
      return {
        state: commit(yearEndState),
        kind: 'career_finished',
        gapEvents: histScan.gapEvents,
      };
    }

    const summary = buildAnnualSummary(yearEndState, currentYear);
    const updatedSummaries = [...yearEndState.annualSummaries, summary];

    // Hard timeline cap at end of 2027
    if (currentYear >= ERA_END_YEAR) {
      const cappedState: CareerState = {
        ...yearEndState,
        currentDate: { year: ERA_END_YEAR, month: 12, period: 'late' },
        annualSummaries: updatedSummaries,
        status: 'finished',
        retirementReason: 'timeline_cap_2027',
        activeLegendStatus: computeActiveLegendStatus(yearEndState),
      };
      return {
        state: commit(cappedState),
        kind: 'career_finished',
        gapEvents: histScan.gapEvents,
        annualSummary: summary,
      };
    }

    const nextYear = currentYear + 1;
    const progressedAttrs = applyAnnualAgeProgression(yearEndState.player, rng);
    const nextAge = yearEndState.player.age + 1;
    const currentTeam = getTeamById(yearEndState.currentTeamId);

    const nextMetaFit =
      nextYear >= 2023 && yearEndState.player.hidden.metaFit === null
        ? rollCs2MetaFit(yearEndState.player.talentIds, rng)
        : yearEndState.player.hidden.metaFit;

    const clearedLang =
      yearEndState.player.languageBarrierCleared ||
      (currentTeam.isInternational &&
        yearEndState.seasonsOnCurrentTeam >= 1 &&
        progressedAttrs.attributes.comms >= 70);

    let nextState: CareerState = {
      ...yearEndState,
      currentDate: { year: nextYear, month: 1, period: 'early' },
      annualSummaries: updatedSummaries,
      player: {
        ...yearEndState.player,
        age: nextAge,
        attributes: progressedAttrs.attributes,
        peakAttributes: progressedAttrs.peakAttributes,
        hidden: { ...yearEndState.player.hidden, metaFit: nextMetaFit },
        languageBarrierCleared: clearedLang,
      },
      teamHistory: updateTeamHistory(
        yearEndState.teamHistory,
        yearEndState.currentTeamId,
        currentYear,
      ),
    };

    // High-tolerance retirement prompt (age >= 32 or aging slump age >= 28 with avgRating < 0.88)
    const retirementPromptEligible =
      nextAge >= 32 || (nextAge >= 28 && summary.tournamentsPlayed >= 2 && summary.avgRating < 0.88);

    if (retirementPromptEligible) {
      const graceYears =
        (nextState.player.isIGL ? IGL_MODIFIER.retirementGraceYears : 0) +
        Math.round(sumTalentHook(nextState.player.talentIds, 'retirementGraceDelta'));
      const retireWeight =
        nextAge < 29
          ? 12
          : clamp(
              38 +
                Math.max(0, nextAge - (31 + graceYears)) * 14 +
                nextState.yearsRefusedRetirement * 16,
              25,
              85,
            );
      const grindWeight = Math.max(25, 100 - retireWeight);

      if (nextState.modeConfig.pauseOnRetirementPrompt) {
        nextState = {
          ...nextState,
          pendingDecision: {
            id: `retirement_${nextYear}`,
            kind: 'retirement',
            date: nextState.currentDate,
            title:
              nextAge >= 32
                ? `已满 ${nextAge} 岁，是否选择体面挂鼠退役，还是继续征战赛场？`
                : `上赛季年度评分偏低 (${summary.avgRating.toFixed(2)})，是否体面退役或继续拼搏？`,
            options: [
              { id: 'retire_now', label: '体面退役，定格生涯高光', autoWeight: retireWeight },
              { id: 'keep_grinding', label: '拒绝挂鼠，只要有队要就继续打', autoWeight: grindWeight },
            ],
          },
        };
        return {
          state: commit(nextState),
          kind: 'annual_review',
          gapEvents: histScan.gapEvents,
          annualSummary: summary,
        };
      }

      const autoRetirement = weightedPick(
        [
          { item: 'retire_now' as const, weight: retireWeight },
          { item: 'keep_grinding' as const, weight: grindWeight },
        ],
        rng,
      );
      if (autoRetirement === 'retire_now') {
        nextState = {
          ...nextState,
          status: 'finished',
          retirementReason: 'graceful_retirement',
        };
        return {
          state: commit(nextState),
          kind: 'career_finished',
          gapEvents: histScan.gapEvents,
          annualSummary: summary,
        };
      }
      nextState = {
        ...nextState,
        yearsRefusedRetirement: nextState.yearsRefusedRetirement + 1,
      };
    }

    // Annual transfer & contract window
    const transferOutcome = finalizeTransferResolution(nextState, nextYear, summary.avgRating, rng);
    nextState = {
      ...transferOutcome.state,
      pendingDecision: transferOutcome.pausedDecision,
    };

    return {
      state: commit(nextState),
      kind: nextState.status === 'finished' ? 'career_finished' : 'annual_review',
      gapEvents: histScan.gapEvents,
      annualSummary: summary,
    };
  }

  // 5. Jump directly to next playable tournament date: scan historical events in (prevDate, targetDate] then roll 0~2 gap events
  let { tournament, entryMode } = nextCandidate;
  let targetDate: SimDate = {
    year: currentEra.year,
    month: tournament.month,
    period: tournament.period,
  };

  const histScan = processHistoricalEventsInWindow(
    inputState,
    currentEra,
    inputState.currentDate,
    targetDate,
    stepInput.historicalEvents,
    tournament.participants,
    rng,
  );
  if (histScan.pausedDecision) {
    const pausedState: CareerState = {
      ...histScan.state,
      gapEvents: [...histScan.state.gapEvents, ...histScan.gapEvents],
      pendingDecision: histScan.pausedDecision,
    };
    return {
      state: commit(pausedState),
      kind: 'decision_required',
      gapEvents: histScan.gapEvents,
    };
  }
  if (histScan.state.status === 'finished') {
    const finishedState: CareerState = {
      ...histScan.state,
      gapEvents: [...histScan.state.gapEvents, ...histScan.gapEvents],
    };
    return {
      state: commit(finishedState),
      kind: 'career_finished',
      gapEvents: histScan.gapEvents,
    };
  }

  const alreadyRolledForTarget = histScan.state.gapEvents.some(
    (ev) => !ev.historical && compareSimDate(ev.date, targetDate) === 0,
  );
  const gapRoll = alreadyRolledForTarget
    ? { state: histScan.state, gapEvents: [] as GapEventLog[], pausedDecision: null }
    : rollGapEventsForJump(
        histScan.state,
        currentEra,
        targetDate,
        tournament.participants,
        stepInput.localHistoryCounts,
        rng,
      );
  let resolvedGapEvents = [...histScan.gapEvents, ...gapRoll.gapEvents];
  let workingState: CareerState = { ...gapRoll.state };

  // If a gap event paused for a steer-mode career decision, stop just before the tournament
  if (gapRoll.pausedDecision) {
    workingState = {
      ...workingState,
      gapEvents: [...workingState.gapEvents, ...resolvedGapEvents],
      pendingDecision: gapRoll.pausedDecision,
    };
    return {
      state: commit(workingState),
      kind: 'decision_required',
      gapEvents: resolvedGapEvents,
    };
  }

  // If a gap event transferred the player mid-jump (e.g. destiny mode giant poach),
  // re-evaluate tournament eligibility and target date for the new club.
  if (workingState.currentTeamId !== inputState.currentTeamId) {
    const newTeam = getTeamById(workingState.currentTeamId);
    const newSnap = getTeamSnapshotForYear(workingState.currentTeamId, currentEra.year);
    const updatedEligibility = evaluateTournamentEligibility(
      newTeam,
      newSnap,
      currentEra,
      tournament,
      getRecentAvgRating(workingState.recentRatings),
    );
    if (updatedEligibility === 'ineligible') {
      const relocated = findNextPlayableTournament(workingState, currentEra);
      if (!relocated) {
        resolvedGapEvents = resolvedGapEvents.map((ev) =>
          ev.historical ? ev : { ...ev, date: inputState.currentDate },
        );
        workingState = {
          ...workingState,
          gapEvents: [...workingState.gapEvents, ...resolvedGapEvents],
        };
        return {
          state: commit(workingState),
          kind: 'decision_resolved',
          gapEvents: resolvedGapEvents,
        };
      }
      tournament = relocated.tournament;
      entryMode = relocated.entryMode;
      targetDate = {
        year: currentEra.year,
        month: tournament.month,
        period: tournament.period,
      };
      resolvedGapEvents = resolvedGapEvents.map((ev) =>
        ev.historical ? ev : { ...ev, date: targetDate },
      );
    } else {
      entryMode = updatedEligibility;
    }
  }

  workingState = {
    ...workingState,
    gapEvents: [...workingState.gapEvents, ...resolvedGapEvents],
  };

  // Rare abrupt ending check (VAC / switch game / matchfix)
  const abruptReason = maybeRollAbruptEnding(workingState, rng);
  if (abruptReason) {
    workingState = {
      ...workingState,
      currentDate: targetDate,
      status: 'finished',
      retirementReason: abruptReason,
    };
    return {
      state: commit(workingState),
      kind: 'career_finished',
      gapEvents: resolvedGapEvents,
    };
  }

  // Advance clock directly to target tournament date
  workingState = { ...workingState, currentDate: targetDate };

  const team = getTeamById(workingState.currentTeamId);
  const teamSnap = getTeamSnapshotForYear(workingState.currentTeamId, currentEra.year);

  // 6. Qualifier weighted roll if not directly invited
  let qualifiedViaQualifier = false;
  if (entryMode === 'qualifier') {
    const pBase = calculateBasePower(workingState.player);
    const qualForm = sampleFormMultiplier(workingState.player, rng);
    const iglBonus = calculateIglCommsBonus(workingState.player, teamSnap.basePower);
    const qualBonus = sumTalentHook(workingState.player.talentIds, 'qualifierBonus') * 25;
    const teamPower = calculateTeamPower(
      teamSnap.basePower,
      pBase,
      qualForm.multiplier,
      iglBonus,
      qualBonus - (workingState.benched ? 8 : 0),
    );
    const difficulty = calculateOpponentEffectivePower(
      tournament.tier === 'MAJOR' ? 81 : tournament.tier === 'T1' ? 78 : 62,
    );
    const qualProb = calculateMapWinProbability(teamPower, difficulty);
    const passed = rng() < qualProb;

    if (!passed) {
      const qualRating = calculatePlayerRating(workingState.player, qualForm, {
        gameVersion: currentEra.gameVersion,
        team,
      });
      const qualStats = derivePlayerMatchStats(qualRating, qualForm, 24, rng, -0.5);
      const qualOppId =
        tournament.participants.find((id) => id !== workingState.currentTeamId) ??
        tournament.realWinner;
      const qualOutcome = resolveConvergedOutcome(
        tournament,
        workingState.currentTeamId,
        'QualifierFailed',
        qualOppId,
      );
      const qualMap =
        currentEra.activeMapPool[Math.floor(rng() * currentEra.activeMapPool.length)]!;
      const failedRecord: TournamentRecord = {
        tournamentId: tournament.id,
        tournamentName: tournament.name,
        year: currentEra.year,
        month: tournament.month,
        period: tournament.period,
        tier: tournament.tier,
        format: resolveTournamentFormat(tournament, currentEra.year),
        lodLevel: tournament.lodLevel,
        finalFormat: tournament.finalFormat,
        teamId: workingState.currentTeamId,
        qualifiedViaQualifier: false,
        placement: 'QualifierFailed',
        championId: qualOutcome.championId,
        finalists: qualOutcome.finalists,
        opponentTeamId: qualOppId,
        stagesPlayed: [],
        playerStats: qualStats,
        wonMvp: false,
        wonEvp: false,
        mapRatings: [{ map: qualMap, rating: round2(clamp(qualStats.rating, RATING_MIN, RATING_MAX)) }],
      };

      workingState = {
        ...workingState,
        tournaments: [...workingState.tournaments, failedRecord],
      };

      return {
        state: commit(workingState),
        kind: 'qualifier_failed',
        gapEvents: resolvedGapEvents,
        tournament: failedRecord,
      };
    }

    qualifiedViaQualifier = true;
  }

  // 7. Run tournament simulation according to LOD level
  const simCtx = {
    player: workingState.player,
    teamId: workingState.currentTeamId,
    era: currentEra,
    tournament,
    qualifiedViaQualifier,
  };

  if (tournament.lodLevel === 1) {
    const record = simulateLOD1Tournament(simCtx, rng);
    workingState = {
      ...workingState,
      tournaments: [...workingState.tournaments, record],
      recentRatings: pushRecentRating(workingState.recentRatings, record.playerStats.rating),
    };
    return {
      state: commit(workingState),
      kind: 'tournament_completed',
      gapEvents: resolvedGapEvents,
      tournament: record,
    };
  }

  if (tournament.lodLevel === 2) {
    const record = simulateLOD2Tournament(simCtx, rng);
    workingState = {
      ...workingState,
      tournaments: [...workingState.tournaments, record],
      recentRatings: pushRecentRating(workingState.recentRatings, record.playerStats.rating),
    };
    return {
      state: commit(workingState),
      kind: 'tournament_completed',
      gapEvents: resolvedGapEvents,
      tournament: record,
    };
  }

  // LOD-3: Major / Katowice / Cologne
  const prelimOutcome = simulateLOD3Prelims(simCtx, rng);
  if (!prelimOutcome.reachedFinal) {
    workingState = {
      ...workingState,
      tournaments: [...workingState.tournaments, prelimOutcome.record],
      recentRatings: pushRecentRating(
        workingState.recentRatings,
        prelimOutcome.record.playerStats.rating,
      ),
    };
    return {
      state: commit(workingState),
      kind: 'tournament_completed',
      gapEvents: resolvedGapEvents,
      tournament: prelimOutcome.record,
    };
  }

  // Entered Grand Final -> suspend and start FinalMatchSession!
  const finalSession = createFinalMatchSession(
    {
      player: workingState.player,
      teamId: workingState.currentTeamId,
      opponentTeamId: prelimOutcome.finalOpponentId,
      era: currentEra,
      tournament,
    },
    rng,
  );

  workingState = {
    ...workingState,
    activeFinal: finalSession,
    pendingFinalContext: {
      tournamentId: tournament.id,
      year: currentEra.year,
      qualifiedViaQualifier,
      stagesPlayed: prelimOutcome.stagesPlayed,
      prelimMapRatings: prelimOutcome.mapRatings,
    },
  };

  return {
    state: commit(workingState),
    kind: 'final_started',
    gapEvents: resolvedGapEvents,
  };
}
