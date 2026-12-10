import { CT_ROLES, IGL_MODIFIER, TALENTS, T_ROLES } from '../data';
import type {
  AttributeKey,
  CTRole,
  FormSample,
  GameVersion,
  PlayerAttributes,
  PlayerMatchStats,
  PlayerProfile,
  RoleConfig,
  TRole,
  TalentConfig,
  TeamConfig,
} from '../types';
import type { Rng } from './prng';

export const RATING_MIN = 0.42;
export const RATING_MAX = 1.85;
export const SOFT_FOOT_MIN_PROB = 0.02;

const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'aim',
  'sense',
  'clutch',
  'utility',
  'comms',
  'mentality',
];

const ENGLISH_NATIVE_COUNTRIES = new Set(['GB', 'US', 'CA', 'AU', 'NZ']);

export function isEnglishNativeCountry(countryCode: string): boolean {
  return ENGLISH_NATIVE_COUNTRIES.has(countryCode);
}

const T_ROLE_MAP: ReadonlyMap<TRole, RoleConfig> = new Map(
  T_ROLES.map((role) => [role.id as TRole, role]),
);

const CT_ROLE_MAP: ReadonlyMap<CTRole, RoleConfig> = new Map(
  CT_ROLES.map((role) => [role.id as CTRole, role]),
);

const TALENT_MAP: ReadonlyMap<string, TalentConfig> = new Map(
  TALENTS.map((talent) => [talent.id, talent]),
);

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sampleStandardNormal(rng: Rng): number {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function getTRoleConfig(roleId: TRole): RoleConfig {
  const role = T_ROLE_MAP.get(roleId);
  if (!role) throw new Error(`Unknown T role: ${roleId}`);
  return role;
}

export function getCTRoleConfig(roleId: CTRole): RoleConfig {
  const role = CT_ROLE_MAP.get(roleId);
  if (!role) throw new Error(`Unknown CT role: ${roleId}`);
  return role;
}

export function sumTalentHook(talentIds: readonly string[], hookKey: string): number {
  let total = 0;
  for (const id of talentIds) {
    const talent = TALENT_MAP.get(id);
    const val = talent?.hooks[hookKey];
    if (typeof val === 'number' && Number.isFinite(val)) {
      total += val;
    }
  }
  return total;
}

function dotAttributes(attrs: PlayerAttributes, weights: PlayerAttributes): number {
  let sum = 0;
  for (const key of ATTRIBUTE_KEYS) {
    sum += attrs[key] * weights[key];
  }
  return sum;
}

/**
 * Dual-side weighted base power P_base in [0, 100].
 */
export function calculateBasePower(
  player: Pick<PlayerProfile, 'attributes' | 'tRole' | 'ctRole'>,
): number {
  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);
  const tScore = dotAttributes(player.attributes, tRole.attrWeights);
  const ctScore = dotAttributes(player.attributes, ctRole.attrWeights);
  return clamp(0.5 * tScore + 0.5 * ctScore, 0, 100);
}

/**
 * Deterministic IGL rating debuff within IGL_MODIFIER.ratingDebuffRange ([-0.15, -0.10]).
 * Higher sense + comms reduces the personal rating penalty toward the upper bound.
 */
export function calculateIglRatingDebuff(attributes: PlayerAttributes): number {
  const [minDebuff, maxDebuff] = IGL_MODIFIER.ratingDebuffRange;
  const iglReadiness = clamp((attributes.sense + attributes.comms) / 200, 0, 1);
  return minDebuff + iglReadiness * (maxDebuff - minDebuff);
}

/**
 * Dual-side rating bias R_bias with optional IGL debuff.
 */
export function calculateRatingBias(
  player: Pick<PlayerProfile, 'tRole' | 'ctRole' | 'isIGL' | 'attributes'>,
): number {
  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);
  const baseBias = 0.5 * tRole.ratingBias + 0.5 * ctRole.ratingBias;
  return baseBias + (player.isIGL ? calculateIglRatingDebuff(player.attributes) : 0);
}

/**
 * Team communication / IGL ceiling bonus term (weighted by 0.10 in T_power).
 * Toggling isIGL on strictly increases team power proportional to (sense + comms + mentality).
 */
export function calculateIglCommsBonus(
  player: Pick<PlayerProfile, 'attributes' | 'tRole' | 'ctRole' | 'isIGL' | 'talentIds'>,
  teamBasePower: number,
): number {
  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);
  const avgTeamImpact = 0.5 * tRole.teamImpactWeight + 0.5 * ctRole.teamImpactWeight;
  const baselineComms = (teamBasePower * 0.6 + player.attributes.comms * 0.4) * avgTeamImpact;

  if (!player.isIGL) {
    return baselineComms;
  }

  const iglCore =
    (player.attributes.sense + player.attributes.comms + player.attributes.mentality) / 3;
  const factor = IGL_MODIFIER.teamCeilingBonusFactor + sumTalentHook(player.talentIds, 'iglTeamBonus');
  return baselineComms + iglCore * Math.max(0.05, factor) * 0.72;
}

/**
 * Rolls CS2 meta adaptation score [0, 100] at the 2023 CS2 transition.
 */
export function rollCs2MetaFit(talentIds: readonly string[], rng: Rng): number {
  const center = 50 + sumTalentHook(talentIds, 'cs2MetaBonus');
  const sampled = center + sampleStandardNormal(rng) * 20;
  return Math.round(clamp(sampled, 0, 100));
}

/**
 * Computes version adaptation multiplier M_meta for CSGO or CS2.
 */
export function calculateCs2MetaMultiplier(
  player: Pick<PlayerProfile, 'tRole' | 'ctRole' | 'hidden' | 'talentIds'>,
  gameVersion: GameVersion,
): number {
  if (gameVersion === 'CSGO') {
    return clamp(1 + sumTalentHook(player.talentIds, 'csgoRatingBonus'), 0.92, 1.08);
  }

  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);
  const avgCs2Penalty = 0.5 * tRole.cs2Penalty + 0.5 * ctRole.cs2Penalty;
  const reduction = clamp(sumTalentHook(player.talentIds, 'cs2PenaltyReduction'), 0, 0.85);
  const effectivePenalty = avgCs2Penalty * (1 - reduction);

  const metaFit = player.hidden.metaFit ?? 50;
  const adaptationShift = ((metaFit - 50) / 50) * 0.08 - effectivePenalty * (1 - metaFit / 100);
  return clamp(1 + adaptationShift, 0.85, 1.1);
}

/**
 * Computes international roster language barrier adjustment (mitigated by comms and talents).
 */
export function calculateLanguageMultiplier(
  player: Pick<
    PlayerProfile,
    'region' | 'countryCode' | 'attributes' | 'talentIds' | 'languageBarrierCleared'
  >,
  team?: Pick<TeamConfig, 'isInternational' | 'countryCode' | 'region'>,
): number {
  if (!team) return 1;

  if (!team.isInternational) {
    const domestic =
      team.countryCode === player.countryCode || team.region === player.region
        ? sumTalentHook(player.talentIds, 'domesticBonus')
        : 0;
    return clamp(1 + domestic, 0.95, 1.06);
  }

  if (player.languageBarrierCleared) {
    return 1;
  }

  let baseBarrier: number;
  if (ENGLISH_NATIVE_COUNTRIES.has(player.countryCode)) {
    baseBarrier = 0;
  } else if (player.region === 'APAC' || player.region === 'CIS') {
    baseBarrier = 0.08;
  } else if (player.region === 'AM') {
    baseBarrier = 0.06;
  } else {
    baseBarrier = 0.035;
  }

  const extraPenalty = sumTalentHook(player.talentIds, 'languageBarrierPenalty');
  const talentReduction = clamp(sumTalentHook(player.talentIds, 'languageBarrierReduction'), 0, 1);
  const commsMitigation = clamp(player.attributes.comms / 100, 0, 1) * 0.65;
  const effectivePenalty = Math.max(
    0,
    (baseBarrier + extraPenalty) * (1 - commsMitigation) * (1 - talentReduction),
  );

  return clamp(1 - effectivePenalty, 0.86, 1);
}

export interface FormSampleOptions {
  isFinal?: boolean;
}

/**
 * Heavy-tail form multiplier M_form:
 * - ~92%-95% truncated normal N(1.0, 0.09) in [0.82, 1.18]
 * - Life Game branch in [1.25, 1.48] (boosted by clutch + talents)
 * - Soft-foot branch in [0.55, 0.78] (mitigated by mentality, hard floor >= 2%)
 */
export function sampleFormMultiplier(
  player: Pick<PlayerProfile, 'attributes' | 'talentIds'>,
  rng: Rng,
  options: FormSampleOptions = {},
): FormSample {
  const mentalityShift = ((player.attributes.mentality - 50) / 50) * 0.02;
  const clutchShift = ((player.attributes.clutch - 50) / 50) * 0.012;

  const softFootTalentDelta =
    sumTalentHook(player.talentIds, 'softFootProbDelta') +
    (options.isFinal ? sumTalentHook(player.talentIds, 'softFootFinalDelta') : 0);
  const lifeGameTalentDelta = sumTalentHook(player.talentIds, 'lifeGameProbDelta');

  const softFootProb = clamp(
    0.045 - mentalityShift + softFootTalentDelta,
    SOFT_FOOT_MIN_PROB,
    0.14,
  );
  const lifeGameProb = clamp(0.025 + clutchShift + lifeGameTalentDelta, 0.015, 0.12);

  const roll = rng();
  if (roll < softFootProb) {
    const multiplier = 0.55 + rng() * (0.78 - 0.55);
    return { multiplier, branch: 'soft_foot', tier: 'C' };
  }

  if (roll < softFootProb + lifeGameProb) {
    const multiplier = 1.25 + rng() * (1.48 - 1.25);
    return { multiplier, branch: 'life_game', tier: 'S' };
  }

  const multiplier = clamp(1 + sampleStandardNormal(rng) * 0.082, 0.82, 1.18);
  return {
    multiplier,
    branch: 'normal',
    tier: multiplier >= 1.05 ? 'A' : 'B',
  };
}

export interface RatingEvalOptions {
  gameVersion?: GameVersion;
  team?: Pick<TeamConfig, 'isInternational' | 'countryCode' | 'region'>;
  isMajorPlayoff?: boolean;
  isFinal?: boolean;
}

/**
 * Estimates single-map / match player rating clamped strictly to [0.42, 1.85].
 * M_form scales the full base rating so heavy-tail Life Games and soft-foot lows
 * span the entire [0.42, 1.85] range (including 70-base Support hitting 1.50+).
 */
export function calculatePlayerRating(
  player: Pick<
    PlayerProfile,
    'attributes' | 'tRole' | 'ctRole' | 'isIGL' | 'hidden' | 'talentIds' | 'region' | 'countryCode' | 'languageBarrierCleared'
  >,
  formSample: FormSample,
  options: RatingEvalOptions = {},
): number {
  const pBase = calculateBasePower(player);
  const rBias = calculateRatingBias(player);
  const gameVersion = options.gameVersion ?? 'CS2';

  const cs2Mult = calculateCs2MetaMultiplier(player, gameVersion);
  const langMult = calculateLanguageMultiplier(player, options.team);
  const stageMult = options.isMajorPlayoff
    ? 1 + sumTalentHook(player.talentIds, 'majorPlayoffMultiplier')
    : 1;
  const mMeta = cs2Mult * langMult * stageMult;

  const flatBonus =
    sumTalentHook(player.talentIds, 'ratingFlatBonus') +
    (!options.isFinal ? sumTalentHook(player.talentIds, 'regularRatingBonus') : 0);

  const baseRating = 0.62 + (pBase / 100) * 0.62 * rBias;
  const iglTacticalLoad = player.isIGL ? -0.014 : 0;
  const rawRating = baseRating * formSample.multiplier * mMeta + flatBonus + iglTacticalLoad;
  return round2(clamp(rawRating, RATING_MIN, RATING_MAX));
}

/**
 * Generates self-consistent box-score & HLTV poster metrics from a target rating and round count.
 */
export function derivePlayerMatchStats(
  rating: number,
  formSample: FormSample,
  totalRounds: number,
  rng: Rng,
  teamWinBias = 0,
): PlayerMatchStats {
  const rounds = Math.max(12, Math.round(totalRounds));
  const clampedRating = round2(clamp(rating, RATING_MIN, RATING_MAX));
  const delta = clampedRating - 1.0;

  const targetKpr = clamp(0.68 + delta * 0.45 + sampleStandardNormal(rng) * 0.035, 0.3, 1.35);
  const kills = Math.max(0, Math.round(targetKpr * rounds));

  const targetDpr = clamp(
    0.67 - delta * 0.25 - teamWinBias * 0.04 + sampleStandardNormal(rng) * 0.03,
    0.32,
    0.95,
  );
  const deaths = clamp(Math.round(targetDpr * rounds), 1, rounds);

  const kpr = round2(kills / rounds);
  const surviving = round1(clamp((1 - deaths / rounds) * 100, 5, 85));
  const adr = round1(
    clamp(73 + delta * 42 + (kpr - 0.68) * 18 + sampleStandardNormal(rng) * 3.5, 36, 138),
  );
  const kast = round1(
    clamp(70 + delta * 24 + teamWinBias * 3 + sampleStandardNormal(rng) * 2.5, 42, 92),
  );
  const roundSwing = round2(
    clamp(delta * 6.4 + teamWinBias * 0.9 + sampleStandardNormal(rng) * 0.45, -8.5, 9.5),
  );
  const multiKills = round1(
    clamp(16 + delta * 18 + sampleStandardNormal(rng) * 2.2, 4, 42),
  );

  return {
    kills,
    deaths,
    kpr,
    surviving,
    adr,
    multiKills,
    kast,
    roundSwing,
    rating: clampedRating,
    formTier: formSample.tier,
    formBranch: formSample.branch,
  };
}

/**
 * Effective age where mechanical decay starts based on T/CT roles and talents.
 */
export function getEffectiveDecayStartAge(
  player: Pick<PlayerProfile, 'tRole' | 'ctRole' | 'talentIds'>,
): number {
  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);
  const baseAge = Math.round(0.5 * tRole.decayStartAge + 0.5 * ctRole.decayStartAge);
  return baseAge + Math.round(sumTalentHook(player.talentIds, 'decayAgeDelta'));
}

/**
 * Applies one season of growth or age-based mechanical decay, returning updated attributes & peaks.
 */
export function applyAnnualAgeProgression(
  player: PlayerProfile,
  rng: Rng,
): { attributes: PlayerAttributes; peakAttributes: PlayerAttributes } {
  const nextAge = player.age + 1;
  const decayStartAge = getEffectiveDecayStartAge(player);
  const potential = player.hidden.potential;
  const attitude = player.hidden.attitude;

  const ceiling = clamp(58 + potential * 0.38, 58, 96);
  const attitudeFactor = 0.65 + (attitude / 100) * 0.7;
  const annualBonus = 1 + sumTalentHook(player.talentIds, 'annualGrowthBonus');
  const stageBonus =
    nextAge <= 21
      ? 1 + sumTalentHook(player.talentIds, 'earlyGrowthBonus')
      : nextAge <= decayStartAge
        ? 1 + sumTalentHook(player.talentIds, 'midCareerGrowthBonus')
        : 1;

  const tRole = getTRoleConfig(player.tRole);
  const ctRole = getCTRoleConfig(player.ctRole);

  const nextAttrs: PlayerAttributes = { ...player.attributes };
  const nextPeak: PlayerAttributes = { ...player.peakAttributes };

  for (const key of ATTRIBUTE_KEYS) {
    const roleWeight = 0.5 * tRole.attrWeights[key] + 0.5 * ctRole.attrWeights[key];
    let delta = 0;

    if (nextAge < decayStartAge) {
      const headroom = Math.max(0, ceiling - nextAttrs[key]);
      const baseGain = (0.65 + roleWeight * 5.2) * attitudeFactor * annualBonus * stageBonus;
      const noise = (rng() - 0.38) * 1.5;
      delta = Math.min(headroom, Math.max(-0.5, baseGain * (headroom / 36 + 0.22) + noise));
    } else {
      const yearsPast = nextAge - decayStartAge + 1;
      const workEthicOffset = (attitude - 50) / 100;
      if (key === 'aim') {
        delta = -(1.85 + yearsPast * 0.75) + workEthicOffset * 0.8 + (rng() - 0.5) * 1.0;
      } else if (key === 'clutch') {
        delta = -(0.85 + yearsPast * 0.35) + workEthicOffset * 0.5 + (rng() - 0.5) * 0.8;
      } else if (key === 'sense' || key === 'comms') {
        // IGLs retain veteran mental edge longer; non-IGLs gradually lose pace so routine event bonuses cannot invert aging.
        if (player.isIGL) {
          delta =
            yearsPast <= 3
              ? 0.35 + (rng() - 0.45) * 0.8
              : -(0.35 + (yearsPast - 3) * 0.35) + (rng() - 0.5) * 0.7;
        } else {
          delta =
            yearsPast <= 1
              ? (rng() - 0.5) * 0.8
              : -(0.45 + (yearsPast - 1) * 0.3) + (rng() - 0.5) * 0.7;
        }
      } else {
        delta = -(0.55 + yearsPast * 0.3) + workEthicOffset * 0.4 + (rng() - 0.5) * 0.7;
      }
    }

    nextAttrs[key] = round1(clamp(nextAttrs[key] + delta, 20, 99));
    nextPeak[key] = Math.max(nextPeak[key], nextAttrs[key]);
  }

  return { attributes: nextAttrs, peakAttributes: nextPeak };
}
