import { COUNTRIES, REGIONS, TALENTS, getEraByYear } from '../data';
import {
  SETUP_POINT_BUDGET,
  createCareer,
  getCTRoleConfig,
  getTRoleConfig,
  getTeamById,
} from '../engine';
import type {
  AttributeKey,
  CTRole,
  CareerSetupInput,
  CountryConfig,
  GameVersion,
  InviteRule,
  PlayerAttributes,
  PlayerProfile,
  Region,
  TRole,
  TalentConfig,
} from '../types';

export { SETUP_POINT_BUDGET };

export const BASE_ATTRIBUTE_DISPLAY = 48;
export const MIN_SINGLE_ALLOCATION = 0;
export const MAX_SINGLE_ALLOCATION = 30;
export const MAX_SELECTED_TALENTS = 3;

export interface AttributeMetaItem {
  key: AttributeKey;
  label: string;
  code: string;
  hint: string;
}

export const ATTRIBUTE_META: readonly AttributeMetaItem[] = [
  { key: 'aim', label: '瞄准', code: 'AIM', hint: '正面架枪与首杀压制' },
  { key: 'sense', label: '思路', code: 'SNS', hint: '中期阅读与指挥增益' },
  { key: 'clutch', label: '残局', code: 'CLT', hint: '1vX 与爆种概率微调' },
  { key: 'utility', label: '道具', code: 'UTL', hint: '战术协同与图池稳定' },
  { key: 'comms', label: '沟通', code: 'COM', hint: '国际纵队语言与指挥' },
  { key: 'mentality', label: '心态', code: 'MNT', hint: '抗压能力与防软脚' },
];

export const INVITE_RULE_LABELS: Record<InviteRule, string> = {
  OPEN: '自由时代 (HLTV 排名 + Minor)',
  PARTNER: '席位制时代 (合作联赛 + RMR)',
  VRS: 'VRS 开放时代 (Valve 区域积分)',
};

export const GAME_VERSION_LABELS: Record<GameVersion, string> = {
  CSGO: 'CS:GO',
  CS2: 'CS2',
};

const TALENT_BY_ID = new Map(TALENTS.map((t) => [t.id, t]));

export function sumAllocatedPoints(allocation: PlayerAttributes): number {
  return (
    allocation.aim +
    allocation.sense +
    allocation.clutch +
    allocation.utility +
    allocation.comms +
    allocation.mentality
  );
}

export function getRemainingPoints(
  allocation: PlayerAttributes,
  budget = SETUP_POINT_BUDGET,
): number {
  return budget - sumAllocatedPoints(allocation);
}

export function createEmptyAllocation(): PlayerAttributes {
  return { aim: 0, sense: 0, clutch: 0, utility: 0, comms: 0, mentality: 0 };
}

export function createBalancedAllocation(): PlayerAttributes {
  return { aim: 10, sense: 10, clutch: 10, utility: 10, comms: 10, mentality: 10 };
}

export function createRoleSuggestedAllocation(
  tRole: TRole,
  ctRole: CTRole,
  isIGL: boolean,
  budget = SETUP_POINT_BUDGET,
): PlayerAttributes {
  const tCfg = getTRoleConfig(tRole);
  const ctCfg = getCTRoleConfig(ctRole);

  const rawWeights: Record<AttributeKey, number> = {
    aim: 0.5 * tCfg.attrWeights.aim + 0.5 * ctCfg.attrWeights.aim,
    sense: 0.5 * tCfg.attrWeights.sense + 0.5 * ctCfg.attrWeights.sense + (isIGL ? 0.12 : 0),
    clutch: 0.5 * tCfg.attrWeights.clutch + 0.5 * ctCfg.attrWeights.clutch,
    utility: 0.5 * tCfg.attrWeights.utility + 0.5 * ctCfg.attrWeights.utility,
    comms: 0.5 * tCfg.attrWeights.comms + 0.5 * ctCfg.attrWeights.comms + (isIGL ? 0.12 : 0),
    mentality: 0.5 * tCfg.attrWeights.mentality + 0.5 * ctCfg.attrWeights.mentality + (isIGL ? 0.04 : 0),
  };

  const keys = ATTRIBUTE_META.map((item) => item.key);
  const weightSum = keys.reduce((acc, k) => acc + rawWeights[k], 0);
  const alloc = createEmptyAllocation();
  let assigned = 0;

  for (const key of keys) {
    const val = Math.min(
      MAX_SINGLE_ALLOCATION,
      Math.floor((rawWeights[key] / weightSum) * budget),
    );
    alloc[key] = val;
    assigned += val;
  }

  // Distribute rounding remainder to highest-weighted attributes without exceeding cap.
  const sortedByWeight = [...keys].sort((a, b) => rawWeights[b] - rawWeights[a]);
  let idx = 0;
  while (assigned < budget) {
    const key = sortedByWeight[idx % sortedByWeight.length]!;
    if (alloc[key] < MAX_SINGLE_ALLOCATION) {
      alloc[key] += 1;
      assigned += 1;
    }
    idx += 1;
    if (idx > budget * 2) break;
  }

  return alloc;
}

/**
 * Adjusts a single attribute allocation by `delta` while enforcing per-stat bounds
 * and total budget invariant (`0 <= sum <= budget`).
 */
export function adjustAttributePoint(
  allocation: PlayerAttributes,
  key: AttributeKey,
  delta: number,
  budget = SETUP_POINT_BUDGET,
): PlayerAttributes {
  if (delta === 0) return allocation;
  const current = allocation[key];
  const remaining = getRemainingPoints(allocation, budget);
  const maxReachable = Math.min(MAX_SINGLE_ALLOCATION, current + Math.max(0, remaining));
  const clamped = Math.max(MIN_SINGLE_ALLOCATION, Math.min(maxReachable, current + delta));
  if (clamped === current) return allocation;
  return { ...allocation, [key]: clamped };
}

/**
 * Returns all talent IDs mutually exclusive with any currently selected talent.
 */
export function getExcludedTalentIds(
  selectedIds: readonly string[],
  allTalents: readonly TalentConfig[] = TALENTS,
): Set<string> {
  const selectedSet = new Set(selectedIds);
  const excluded = new Set<string>();

  for (const id of selectedIds) {
    const cfg = TALENT_BY_ID.get(id) ?? allTalents.find((t) => t.id === id);
    if (!cfg) continue;
    for (const ex of cfg.exclusiveWith) {
      if (!selectedSet.has(ex)) excluded.add(ex);
    }
  }

  for (const talent of allTalents) {
    if (selectedSet.has(talent.id)) continue;
    if (talent.exclusiveWith.some((ex) => selectedSet.has(ex))) {
      excluded.add(talent.id);
    }
  }

  return excluded;
}

export function hasExclusiveTalentConflict(selectedIds: readonly string[]): boolean {
  const selectedSet = new Set(selectedIds);
  for (const id of selectedSet) {
    const cfg = TALENT_BY_ID.get(id);
    if (!cfg) continue;
    if (cfg.exclusiveWith.some((ex) => ex !== id && selectedSet.has(ex))) {
      return true;
    }
  }
  return false;
}

export function toggleTalentSelection(
  talentId: string,
  selectedIds: readonly string[],
  pool: readonly TalentConfig[],
  maxSelected = MAX_SELECTED_TALENTS,
): string[] {
  if (selectedIds.includes(talentId)) {
    return selectedIds.filter((id) => id !== talentId);
  }
  if (selectedIds.length >= maxSelected) {
    return [...selectedIds];
  }
  if (!pool.some((t) => t.id === talentId)) {
    return [...selectedIds];
  }
  const excluded = getExcludedTalentIds(selectedIds, pool);
  if (excluded.has(talentId)) {
    return [...selectedIds];
  }
  return [...selectedIds, talentId];
}

export function getCountriesForRegion(region: Region): readonly CountryConfig[] {
  return REGIONS.find((r) => r.id === region)?.countries ?? [];
}

export function resolveCountryForRegion(nextRegion: Region, currentCountryCode: string): string {
  const list = getCountriesForRegion(nextRegion);
  if (list.some((c) => c.code === currentCountryCode)) {
    return currentCountryCode;
  }
  return list[0]?.code ?? 'CN';
}

export function getCountryByCode(code: string): CountryConfig | undefined {
  return COUNTRIES.find((c) => c.code === code);
}

export interface SteerSetupDraft {
  playerId: string;
  realName: string;
  region: Region;
  countryCode: string;
  tRole: TRole;
  ctRole: CTRole;
  isIGL: boolean;
  debutYear: number;
  selectedTalentIds: string[];
  allocatedPoints: PlayerAttributes;
}

export interface SteerValidationResult {
  valid: boolean;
  errors: {
    playerId?: string;
    points?: string;
    talents?: string;
  };
}

export function validateSteerDraft(draft: SteerSetupDraft): SteerValidationResult {
  const errors: SteerValidationResult['errors'] = {};
  const trimmedId = draft.playerId.trim();

  if (trimmedId.length === 0) {
    errors.playerId = '请填写游戏 ID 或点击右侧按钮随机生成。';
  } else if (trimmedId.length > 20) {
    errors.playerId = '游戏 ID 长度不能超过 20 个字符。';
  }

  const remaining = getRemainingPoints(draft.allocatedPoints);
  if (remaining !== 0) {
    errors.points =
      remaining > 0
        ? `尚有 ${remaining} 点初始属性未分配，请分配完毕后再开启生涯。`
        : `初始属性超出上限 ${Math.abs(remaining)} 点，请调整至总计 ${SETUP_POINT_BUDGET} 点。`;
  }

  if (draft.selectedTalentIds.length < MAX_SELECTED_TALENTS) {
    errors.talents = `请从十连池中选满 ${MAX_SELECTED_TALENTS} 个开局天赋（当前已选 ${draft.selectedTalentIds.length} 个）。`;
  } else if (draft.selectedTalentIds.length > MAX_SELECTED_TALENTS) {
    errors.talents = `最多选择 ${MAX_SELECTED_TALENTS} 个初始天赋。`;
  } else if (new Set(draft.selectedTalentIds).size !== draft.selectedTalentIds.length) {
    errors.talents = '已选天赋存在重复项，请重新选择。';
  } else if (hasExclusiveTalentConflict(draft.selectedTalentIds)) {
    errors.talents = '已选天赋存在互斥冲突，请取消其中一项。';
  }

  return {
    valid: !errors.playerId && !errors.points && !errors.talents,
    errors,
  };
}

export function buildSteerSetupInput(draft: SteerSetupDraft, seed: number): CareerSetupInput {
  const validation = validateSteerDraft(draft);
  if (!validation.valid) {
    const firstMsg =
      validation.errors.playerId ?? validation.errors.points ?? validation.errors.talents ?? '配置无效';
    throw new Error(firstMsg);
  }

  return {
    mode: 'steer',
    seed,
    playerId: draft.playerId.trim(),
    realName: draft.realName.trim() || undefined,
    region: draft.region,
    countryCode: draft.countryCode,
    tRole: draft.tRole,
    ctRole: draft.ctRole,
    isIGL: draft.isIGL,
    debutYear: draft.debutYear,
    talentIds: [...draft.selectedTalentIds],
    allocatedPoints: { ...draft.allocatedPoints },
  };
}

export interface DestinyRollPreview {
  seed: number;
  player: PlayerProfile;
  countryName: string;
  regionName: string;
  teamId: string;
  teamName: string;
  teamShortName: string;
  gameVersion: GameVersion;
  inviteRule: InviteRule;
  talents: TalentConfig[];
}

/**
 * Deterministically previews the exact CareerState that `startCareer({ mode: 'destiny', seed })`
 * will create, guaranteeing zero divergence between the roulette display and the started career.
 */
export function prepareDestinyRoll(seed: number): DestinyRollPreview {
  const state = createCareer({ mode: 'destiny', seed });
  const team = getTeamById(state.currentTeamId);
  const era = getEraByYear(state.player.debutYear);
  const country = getCountryByCode(state.player.countryCode);
  const region = REGIONS.find((r) => r.id === state.player.region);
  const talents = state.player.talentIds
    .map((id) => TALENT_BY_ID.get(id))
    .filter((t): t is TalentConfig => Boolean(t));

  return {
    seed,
    player: state.player,
    countryName: country?.name ?? state.player.countryCode,
    regionName: region?.name ?? state.player.region,
    teamId: team.id,
    teamName: team.name,
    teamShortName: team.shortName,
    gameVersion: era?.gameVersion ?? 'CS2',
    inviteRule: era?.inviteRule ?? 'VRS',
    talents,
  };
}

let seedCounter = 1;

export function generateSessionSeed(): number {
  seedCounter = (seedCounter + 1) & 0xffff;
  const nowPart = Date.now() & 0xffffffff;
  return ((nowPart ^ (seedCounter * 2654435761)) >>> 0) || 1;
}
