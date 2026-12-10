import type {
  AchievementConfig,
  CTRole,
  CareerSealTier,
  CooldownPolicy,
  EraYearConfig,
  EventCategory,
  GameEventConfig,
  GameVersion,
  HistoricalEraEvent,
  HistoricalEventScope,
  InviteRule,
  MatchNarrativeTone,
  NarrativeTemplatesData,
  Period,
  Region,
  RegionConfig,
  RegionScope,
  TRole,
  TeamConfig,
  TeamTier,
  TournamentFormat,
  TournamentTier,
} from '../types';

export const ADMIN_CATEGORIES = [
  'schedule-teams',
  'memes-achievements',
  'historical-events',
] as const;

export type AdminCategory = (typeof ADMIN_CATEGORIES)[number];

export const ERA_YEARS = [
  2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027,
] as const;

export const TOURNAMENT_FORMATS: readonly TournamentFormat[] = [
  'swiss',
  'gsl_groups',
  'double_elim',
  'single_elim',
  'round_robin',
  'play_in_gsl',
];

export const TOURNAMENT_TIERS: readonly TournamentTier[] = ['MAJOR', 'T1', 'T2'];
export const PERIODS: readonly Period[] = ['early', 'mid', 'late'];
export const REGIONS_LIST: readonly Region[] = ['EU', 'CIS', 'APAC', 'AM'];
export const REGION_SCOPES: readonly RegionScope[] = ['GLOBAL', 'EU', 'CIS', 'APAC', 'AM'];
export const TEAM_TIERS: readonly TeamTier[] = ['S', 'A', 'B', 'C'];
export const GAME_VERSIONS: readonly GameVersion[] = ['CSGO', 'CS2'];
export const INVITE_RULES: readonly InviteRule[] = ['OPEN', 'PARTNER', 'VRS'];
export const EVENT_CATEGORIES: readonly EventCategory[] = [
  'cs_lore',
  'esports_meme',
  'regional',
  'internet',
  'career_turn',
];
export const COOLDOWN_POLICIES: readonly CooldownPolicy[] = [
  'ONCE_PER_CAREER',
  'COOLDOWN_YEARS',
  'REPEATABLE',
];
export const HISTORICAL_SCOPES: readonly HistoricalEventScope[] = ['era_global', 'team_specific'];
export const T_ROLE_IDS: readonly TRole[] = ['Entry', 'Trader', 'Lurker', 'AWPer', 'Support'];
export const CT_ROLE_IDS: readonly CTRole[] = ['Anchor', 'Rotator', 'AWPer', 'Support'];
export const ALLOWED_PLACEHOLDERS: ReadonlySet<string> = new Set([
  'id',
  'team',
  'opp',
  'map',
  'teammate',
  'rating',
]);

export interface AdminDatasetPayload {
  scheduleTeams: {
    eras: Record<string, EraYearConfig>;
    teams: TeamConfig[];
  };
  memesAchievements: {
    narrative: NarrativeTemplatesData;
    events: GameEventConfig[];
    achievements: AchievementConfig[];
  };
  historicalEvents: {
    historicalEvents: HistoricalEraEvent[];
  };
  meta: {
    regions: RegionConfig[];
    tRoles: readonly TRole[];
    ctRoles: readonly CTRole[];
    years: readonly number[];
  };
}

export interface ScheduleTeamsUpdatePayload {
  eras?: Record<string, EraYearConfig>;
  teams?: TeamConfig[];
}

export interface MemesAchievementsUpdatePayload {
  narrative?: NarrativeTemplatesData;
  events?: GameEventConfig[];
  achievements?: AchievementConfig[];
}

export interface HistoricalEventsUpdatePayload {
  historicalEvents: HistoricalEraEvent[];
}

export interface AdminValidationResult {
  ok: boolean;
  errors: string[];
}

const EMOJI_PATTERN = /\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F1E6}-\u{1F1FF}]/u;
const PERIOD_RANK: Record<Period, number> = { early: 0, mid: 1, late: 2 };
const VALID_YEAR_SET = new Set<number>(ERA_YEARS);
const VALID_FORMAT_SET = new Set<string>(TOURNAMENT_FORMATS);
const VALID_TIER_SET = new Set<string>(TOURNAMENT_TIERS);
const VALID_PERIOD_SET = new Set<string>(PERIODS);
const VALID_REGION_SET = new Set<string>(REGIONS_LIST);
const VALID_REGION_SCOPE_SET = new Set<string>(REGION_SCOPES);
const VALID_TEAM_TIER_SET = new Set<string>(TEAM_TIERS);
const VALID_GAME_VERSION_SET = new Set<string>(GAME_VERSIONS);
const VALID_INVITE_RULE_SET = new Set<string>(INVITE_RULES);
const VALID_EVENT_CATEGORY_SET = new Set<string>(EVENT_CATEGORIES);
const VALID_COOLDOWN_POLICY_SET = new Set<string>(COOLDOWN_POLICIES);
const VALID_HISTORICAL_SCOPE_SET = new Set<string>(HISTORICAL_SCOPES);
const VALID_T_ROLE_SET = new Set<string>(T_ROLE_IDS);
const VALID_CT_ROLE_SET = new Set<string>(CT_ROLE_IDS);

const MATCH_REPORT_KEYS: readonly MatchNarrativeTone[] = [
  'normal_win',
  'life_game',
  'soft_foot',
  'empty_frag_loss',
];

const COMMUNITY_QUOTE_KEYS: readonly (keyof NarrativeTemplatesData['communityQuotes'])[] = [
  'lifeGame',
  'highAuraSoftFoot',
  'lowAuraSoftFoot',
  'neutralSoftFoot',
  'emptyFragLoss',
  'normalWin',
  'normalLoss',
  'iglPraise',
  'iglBlame',
  'pensionGrind',
];

const EPITAPH_KEYS: readonly CareerSealTier[] = [
  'GOAT',
  'HALL OF FAME',
  'TOP TIER LEGEND',
  'STAR PRO',
  'JOURNEYMAN',
  'BENCH WARMER',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function scanEmoji(value: unknown, path: string, errors: string[]): void {
  if (typeof value === 'string') {
    if (EMOJI_PATTERN.test(value)) {
      errors.push(`${path}: 禁止包含 Unicode Emoji`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      scanEmoji(value[i], `${path}[${i}]`, errors);
    }
    return;
  }
  if (isRecord(value)) {
    for (const [key, nested] of Object.entries(value)) {
      scanEmoji(nested, `${path}.${key}`, errors);
    }
  }
}

function validatePlaceholders(text: string, path: string, errors: string[]): void {
  const matches = text.matchAll(/\{([^}]+)\}/g);
  for (const match of matches) {
    const token = match[1];
    if (token !== undefined && !ALLOWED_PLACEHOLDERS.has(token)) {
      errors.push(`${path}: 不允许的模板占位符 "{${token}}"`);
    }
  }
}

function validateEffects(effects: unknown, path: string, errors: string[]): void {
  if (!isRecord(effects)) {
    errors.push(`${path}: effects 必须是键值对对象`);
    return;
  }
  for (const [key, val] of Object.entries(effects)) {
    if (!isNonEmptyString(key)) {
      errors.push(`${path}: effect 键名不能为空`);
      continue;
    }
    const valid =
      (typeof val === 'number' && Number.isFinite(val)) ||
      typeof val === 'boolean' ||
      isNonEmptyString(val);
    if (!valid) {
      errors.push(`${path}.${key}: effect 值必须是有限数字、布尔或非空字符串`);
    }
  }
}

export function isAdminCategory(value: string): value is AdminCategory {
  return (ADMIN_CATEGORIES as readonly string[]).includes(value);
}

export function validateTeamsData(
  teams: unknown,
  allEras?: Record<string, EraYearConfig>,
  historicalEvents?: readonly HistoricalEraEvent[],
): AdminValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(teams) || teams.length === 0) {
    return { ok: false, errors: ['teams 必须为非空数组'] };
  }

  scanEmoji(teams, 'teams', errors);
  const teamIds = new Set<string>();
  const validTeams: TeamConfig[] = [];

  for (let i = 0; i < teams.length; i += 1) {
    const raw = teams[i];
    const p = `teams[${i}]`;
    if (!isRecord(raw)) {
      errors.push(`${p}: 必须为对象`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${p}.id: 不能为空`);
    } else if (teamIds.has(raw.id)) {
      errors.push(`${p}.id: 重复的战队 ID "${raw.id}"`);
    } else {
      teamIds.add(raw.id);
    }

    if (!isNonEmptyString(raw.name)) errors.push(`${p}.name: 不能为空`);
    if (typeof raw.shortName !== 'string' || raw.shortName.length < 2 || raw.shortName.length > 4) {
      errors.push(`${p}.shortName: 必须为 2–4 位字符`);
    }
    if (typeof raw.region !== 'string' || !VALID_REGION_SET.has(raw.region)) {
      errors.push(`${p}.region: 无效赛区`);
    }
    if (typeof raw.countryCode !== 'string' || !/^[A-Z]{2}$/.test(raw.countryCode)) {
      errors.push(`${p}.countryCode: 必须为 2 位大写 ISO 国家代码`);
    }
    if (typeof raw.isInternational !== 'boolean') {
      errors.push(`${p}.isInternational: 必须为布尔值`);
    }

    if (!Array.isArray(raw.snapshots) || raw.snapshots.length === 0) {
      errors.push(`${p}.snapshots: 至少需要 1 条年度快照`);
      continue;
    }

    const parsedRanges: Array<[number, number]> = [];
    for (let j = 0; j < raw.snapshots.length; j += 1) {
      const snap = raw.snapshots[j];
      const sp = `${p}.snapshots[${j}]`;
      if (!isRecord(snap)) {
        errors.push(`${sp}: 必须为对象`);
        continue;
      }
      if (
        !Array.isArray(snap.years) ||
        snap.years.length !== 2 ||
        !Number.isInteger(snap.years[0]) ||
        !Number.isInteger(snap.years[1]) ||
        (snap.years[0] as number) > (snap.years[1] as number)
      ) {
        errors.push(`${sp}.years: 必须为 [startYear, endYear] 整数闭区间且 start <= end`);
      } else {
        parsedRanges.push([snap.years[0] as number, snap.years[1] as number]);
      }

      if (typeof snap.tier !== 'string' || !VALID_TEAM_TIER_SET.has(snap.tier)) {
        errors.push(`${sp}.tier: 必须为 S/A/B/C`);
      }
      if (
        typeof snap.basePower !== 'number' ||
        !Number.isFinite(snap.basePower) ||
        snap.basePower < 0 ||
        snap.basePower > 100
      ) {
        errors.push(`${sp}.basePower: 必须为 0–100 的数值`);
      }
      if (!isNonEmptyString(snap.permaban)) {
        errors.push(`${sp}.permaban: 不能为空`);
      }
      if (
        !Array.isArray(snap.strongMaps) ||
        snap.strongMaps.length === 0 ||
        !snap.strongMaps.every((m) => isNonEmptyString(m))
      ) {
        errors.push(`${sp}.strongMaps: 必须为非空地图名称数组`);
      } else if (typeof snap.permaban === 'string' && snap.strongMaps.includes(snap.permaban)) {
        errors.push(`${sp}.strongMaps: 不能包含 permaban "${snap.permaban}"`);
      }

      if (
        !Array.isArray(snap.coreRoster) ||
        snap.coreRoster.length !== 5 ||
        !snap.coreRoster.every((r) => isNonEmptyString(r)) ||
        new Set(snap.coreRoster).size !== 5
      ) {
        errors.push(`${sp}.coreRoster: 必须为 5 名不重复的非空选手 ID`);
      }
      if (!Array.isArray(snap.tags) || !snap.tags.every((t) => isNonEmptyString(t))) {
        errors.push(`${sp}.tags: 必须为非空字符串数组`);
      }
    }

    parsedRanges.sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < parsedRanges.length; k += 1) {
      if (parsedRanges[k]![0] <= parsedRanges[k - 1]![1]) {
        errors.push(`${p}.snapshots: 年份区间存在重叠`);
        break;
      }
    }

    validTeams.push(raw as unknown as TeamConfig);
  }

  if ((allEras || historicalEvents) && errors.length === 0) {
    const teamById = new Map(validTeams.map((t) => [t.id, t]));
    if (allEras) {
      for (const era of Object.values(allEras)) {
        if (!era || !Array.isArray(era.schedule)) continue;
        for (const item of era.schedule) {
          if (!item || !Array.isArray(item.participants)) continue;
          for (const teamId of item.participants) {
            const team = teamById.get(teamId);
            if (!team) {
              errors.push(`eras.${era.year}.${item.id}: 参赛队伍 "${teamId}" 在 teams.json 中不存在`);
            } else if (
              !team.snapshots.some((s) => s.years[0] <= era.year && era.year <= s.years[1])
            ) {
              errors.push(`eras.${era.year}.${item.id}: 战队 "${teamId}" 缺少覆盖 ${era.year} 年的快照`);
            }
          }
        }
      }
    }
    if (historicalEvents) {
      for (const hist of historicalEvents) {
        if (hist.scope !== 'team_specific' || !Array.isArray(hist.targetTeamIds)) continue;
        for (const teamId of hist.targetTeamIds) {
          if (!teamById.has(teamId)) {
            errors.push(`historicalEvents.${hist.id}: 涉事战队 "${teamId}" 在 teams.json 中不存在`);
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateEraYearData(
  era: unknown,
  expectedYear: number,
  teams: readonly TeamConfig[],
  otherEraTournamentIds?: ReadonlySet<string>,
): AdminValidationResult {
  const errors: string[] = [];
  const p = `eras.${expectedYear}`;
  if (!VALID_YEAR_SET.has(expectedYear)) {
    return { ok: false, errors: [`非法年份 "${expectedYear}"，允许范围 2014–2027`] };
  }
  if (!isRecord(era)) {
    return { ok: false, errors: [`${p}: 必须为对象`] };
  }

  scanEmoji(era, p, errors);

  if (era.year !== expectedYear) {
    errors.push(`${p}.year: 必须与年份键 ${expectedYear} 一致`);
  }
  if (typeof era.gameVersion !== 'string' || !VALID_GAME_VERSION_SET.has(era.gameVersion)) {
    errors.push(`${p}.gameVersion: 必须为 CSGO 或 CS2`);
  }
  if (typeof era.inviteRule !== 'string' || !VALID_INVITE_RULE_SET.has(era.inviteRule)) {
    errors.push(`${p}.inviteRule: 必须为 OPEN / PARTNER / VRS`);
  }
  if (
    !Array.isArray(era.activeMapPool) ||
    era.activeMapPool.length !== 7 ||
    !era.activeMapPool.every((m) => isNonEmptyString(m)) ||
    new Set(era.activeMapPool).size !== 7
  ) {
    errors.push(`${p}.activeMapPool: 必须为 7 张不重复的非空地图名`);
  }
  if (!Array.isArray(era.eraEvents) || !era.eraEvents.every((e) => isNonEmptyString(e))) {
    errors.push(`${p}.eraEvents: 必须为非空字符串数组`);
  }

  if (!Array.isArray(era.schedule) || era.schedule.length === 0) {
    errors.push(`${p}.schedule: 至少需要 1 项赛事`);
    return { ok: false, errors };
  }

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const seenTournamentIds = new Set<string>();
  let prevSortKey = -1;

  for (let i = 0; i < era.schedule.length; i += 1) {
    const item = era.schedule[i];
    const tp = `${p}.schedule[${i}]`;
    if (!isRecord(item)) {
      errors.push(`${tp}: 必须为对象`);
      continue;
    }

    if (!isNonEmptyString(item.id)) {
      errors.push(`${tp}.id: 不能为空`);
    } else if (seenTournamentIds.has(item.id) || otherEraTournamentIds?.has(item.id)) {
      errors.push(`${tp}.id: 赛事 ID "${item.id}" 与其他赛事重复`);
    } else {
      seenTournamentIds.add(item.id);
    }

    if (!isNonEmptyString(item.name)) errors.push(`${tp}.name: 不能为空`);

    const validMonth =
      typeof item.month === 'number' &&
      Number.isInteger(item.month) &&
      item.month >= 1 &&
      item.month <= 12;
    const validPeriod = typeof item.period === 'string' && VALID_PERIOD_SET.has(item.period);
    if (!validMonth) errors.push(`${tp}.month: 必须为 1–12 整数`);
    if (!validPeriod) errors.push(`${tp}.period: 必须为 early / mid / late`);
    if (validMonth && validPeriod) {
      const sortKey = (item.month as number) * 3 + PERIOD_RANK[item.period as Period];
      if (sortKey <= prevSortKey) {
        errors.push(`${tp}: 赛程必须按 (month, period) 严格递增排序`);
      }
      prevSortKey = sortKey;
    }

    if (typeof item.tier !== 'string' || !VALID_TIER_SET.has(item.tier)) {
      errors.push(`${tp}.tier: 必须为 MAJOR / T1 / T2`);
    }
    if (item.format !== undefined) {
      if (typeof item.format !== 'string' || !VALID_FORMAT_SET.has(item.format)) {
        errors.push(`${tp}.format: 非法赛制 "${String(item.format)}"`);
      }
    }
    if (item.lodLevel !== 1 && item.lodLevel !== 2 && item.lodLevel !== 3) {
      errors.push(`${tp}.lodLevel: 必须为 1 / 2 / 3`);
    }
    if (item.tier === 'MAJOR' && item.lodLevel !== 3) {
      errors.push(`${tp}.lodLevel: MAJOR 赛事的 lodLevel 必须为 3`);
    }
    if (typeof item.regionScope !== 'string' || !VALID_REGION_SCOPE_SET.has(item.regionScope)) {
      errors.push(`${tp}.regionScope: 无效赛区范围`);
    }
    if (typeof item.crossRegionInvite !== 'boolean') {
      errors.push(`${tp}.crossRegionInvite: 必须为布尔值`);
    }
    if (typeof item.hasQualifier !== 'boolean') {
      errors.push(`${tp}.hasQualifier: 必须为布尔值`);
    }
    if (item.finalFormat !== 'BO3' && item.finalFormat !== 'BO5') {
      errors.push(`${tp}.finalFormat: 必须为 BO3 或 BO5`);
    }
    if (
      !Array.isArray(item.stages) ||
      item.stages.length === 0 ||
      !item.stages.every((s) => isNonEmptyString(s))
    ) {
      errors.push(`${tp}.stages: 必须为非空阶段数组`);
    } else if (item.lodLevel === 3 && item.stages[item.stages.length - 1] !== 'Final') {
      errors.push(`${tp}.stages: LOD-3 赛事最后阶段必须为 "Final"`);
    }

    if (
      !Array.isArray(item.participants) ||
      item.participants.length < 4 ||
      !item.participants.every((id) => isNonEmptyString(id)) ||
      new Set(item.participants).size !== item.participants.length
    ) {
      errors.push(`${tp}.participants: 至少需要 4 支不重复战队 ID`);
    } else {
      for (const teamId of item.participants as string[]) {
        const team = teamById.get(teamId);
        if (!team) {
          errors.push(`${tp}.participants: 未知战队 ID "${teamId}"`);
        } else if (
          !team.snapshots.some((s) => s.years[0] <= expectedYear && expectedYear <= s.years[1])
        ) {
          errors.push(`${tp}.participants: 战队 "${teamId}" 在 ${expectedYear} 年无阵容快照`);
        }
      }

      if (
        !Array.isArray(item.realFinalists) ||
        item.realFinalists.length !== 2 ||
        item.realFinalists[0] === item.realFinalists[1] ||
        !item.participants.includes(item.realFinalists[0]) ||
        !item.participants.includes(item.realFinalists[1])
      ) {
        errors.push(`${tp}.realFinalists: 必须为 2 支互异且存在于 participants 中的战队`);
      } else if (
        typeof item.realWinner !== 'string' ||
        !item.realFinalists.includes(item.realWinner)
      ) {
        errors.push(`${tp}.realWinner: 必须是 realFinalists 之一`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateNarrativeData(narrative: unknown): AdminValidationResult {
  const errors: string[] = [];
  if (!isRecord(narrative)) {
    return { ok: false, errors: ['narrative 必须为对象'] };
  }

  scanEmoji(narrative, 'narrative', errors);

  const checkStringArray = (val: unknown, path: string) => {
    if (!Array.isArray(val) || val.length === 0) {
      errors.push(`${path}: 必须为非空字符串数组`);
      return;
    }
    for (let i = 0; i < val.length; i += 1) {
      const line = val[i];
      if (!isNonEmptyString(line)) {
        errors.push(`${path}[${i}]: 模板文本不能为空`);
      } else {
        validatePlaceholders(line, `${path}[${i}]`, errors);
      }
    }
  };

  if (!isRecord(narrative.matchReports)) {
    errors.push('narrative.matchReports: 必须为对象');
  } else {
    for (const key of MATCH_REPORT_KEYS) {
      checkStringArray(narrative.matchReports[key], `narrative.matchReports.${key}`);
    }
  }

  checkStringArray(narrative.normalLoss, 'narrative.normalLoss');
  checkStringArray(narrative.qualifierFailed, 'narrative.qualifierFailed');

  if (!isRecord(narrative.communityQuotes)) {
    errors.push('narrative.communityQuotes: 必须为对象');
  } else {
    for (const key of COMMUNITY_QUOTE_KEYS) {
      checkStringArray(narrative.communityQuotes[key], `narrative.communityQuotes.${key}`);
    }
  }

  if (!isRecord(narrative.epitaphs)) {
    errors.push('narrative.epitaphs: 必须为对象');
  } else {
    for (const key of EPITAPH_KEYS) {
      checkStringArray(narrative.epitaphs[key], `narrative.epitaphs.${key}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateEventsData(
  events: unknown,
  validCountryCodes?: ReadonlySet<string>,
): AdminValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(events) || events.length === 0) {
    return { ok: false, errors: ['events 必须为非空数组'] };
  }

  scanEmoji(events, 'events', errors);
  const seenIds = new Set<string>();

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const p = `events[${i}]`;
    if (!isRecord(ev)) {
      errors.push(`${p}: 必须为对象`);
      continue;
    }

    if (!isNonEmptyString(ev.id)) {
      errors.push(`${p}.id: 不能为空`);
    } else if (seenIds.has(ev.id)) {
      errors.push(`${p}.id: 重复的事件 ID "${ev.id}"`);
    } else {
      seenIds.add(ev.id);
    }

    if (typeof ev.category !== 'string' || !VALID_EVENT_CATEGORY_SET.has(ev.category)) {
      errors.push(`${p}.category: 无效分类`);
    }
    if (typeof ev.cooldownPolicy !== 'string' || !VALID_COOLDOWN_POLICY_SET.has(ev.cooldownPolicy)) {
      errors.push(`${p}.cooldownPolicy: 无效冷却策略`);
    } else if (ev.cooldownPolicy === 'COOLDOWN_YEARS') {
      if (
        typeof ev.cooldownYears !== 'number' ||
        !Number.isInteger(ev.cooldownYears) ||
        ev.cooldownYears <= 0
      ) {
        errors.push(`${p}.cooldownYears: COOLDOWN_YEARS 策略必须填写正整数年数`);
      }
    } else if (ev.cooldownYears !== undefined) {
      errors.push(`${p}.cooldownYears: 非 COOLDOWN_YEARS 策略不应包含 cooldownYears`);
    }

    if (!isRecord(ev.trigger)) {
      errors.push(`${p}.trigger: 必须为对象`);
    } else {
      const tr = ev.trigger;
      if (typeof tr.baseWeight !== 'number' || !Number.isFinite(tr.baseWeight) || tr.baseWeight <= 0) {
        errors.push(`${p}.trigger.baseWeight: 必须为大于 0 的数字`);
      }
      if (
        tr.minYear !== undefined &&
        (typeof tr.minYear !== 'number' || !Number.isInteger(tr.minYear) || !VALID_YEAR_SET.has(tr.minYear))
      ) {
        errors.push(`${p}.trigger.minYear: 必须为 2014–2027 整数`);
      }
      if (
        tr.maxYear !== undefined &&
        (typeof tr.maxYear !== 'number' || !Number.isInteger(tr.maxYear) || !VALID_YEAR_SET.has(tr.maxYear))
      ) {
        errors.push(`${p}.trigger.maxYear: 必须为 2014–2027 整数`);
      }
      if (typeof tr.minYear === 'number' && typeof tr.maxYear === 'number' && tr.minYear > tr.maxYear) {
        errors.push(`${p}.trigger: minYear 不能大于 maxYear`);
      }
      if (
        tr.minAge !== undefined &&
        (typeof tr.minAge !== 'number' || !Number.isInteger(tr.minAge) || tr.minAge < 15 || tr.minAge > 60)
      ) {
        errors.push(`${p}.trigger.minAge: 必须为 15–60 整数`);
      }
      if (
        tr.maxAge !== undefined &&
        (typeof tr.maxAge !== 'number' || !Number.isInteger(tr.maxAge) || tr.maxAge < 15 || tr.maxAge > 60)
      ) {
        errors.push(`${p}.trigger.maxAge: 必须为 15–60 整数`);
      }
      if (typeof tr.minAge === 'number' && typeof tr.maxAge === 'number' && tr.minAge > tr.maxAge) {
        errors.push(`${p}.trigger: minAge 不能大于 maxAge`);
      }
      if (
        tr.minRating !== undefined &&
        (typeof tr.minRating !== 'number' || !Number.isFinite(tr.minRating) || tr.minRating < 0)
      ) {
        errors.push(`${p}.trigger.minRating: 必须为非负有限数字`);
      }
      if (
        tr.maxRating !== undefined &&
        (typeof tr.maxRating !== 'number' || !Number.isFinite(tr.maxRating) || tr.maxRating < 0)
      ) {
        errors.push(`${p}.trigger.maxRating: 必须为非负有限数字`);
      }
      if (
        typeof tr.minRating === 'number' &&
        typeof tr.maxRating === 'number' &&
        tr.minRating > tr.maxRating
      ) {
        errors.push(`${p}.trigger: minRating 不能大于 maxRating`);
      }
      if (tr.regions !== undefined) {
        if (!Array.isArray(tr.regions) || !tr.regions.every((r) => typeof r === 'string' && VALID_REGION_SET.has(r))) {
          errors.push(`${p}.trigger.regions: 包含无效赛区`);
        }
      }
      if (tr.countries !== undefined) {
        if (
          !Array.isArray(tr.countries) ||
          !tr.countries.every(
            (c) =>
              typeof c === 'string' &&
              /^[A-Z]{2}$/.test(c) &&
              (!validCountryCodes || validCountryCodes.has(c)),
          )
        ) {
          errors.push(`${p}.trigger.countries: 包含无效国家码`);
        }
      }
      if (tr.tRoles !== undefined) {
        if (!Array.isArray(tr.tRoles) || !tr.tRoles.every((r) => typeof r === 'string' && VALID_T_ROLE_SET.has(r))) {
          errors.push(`${p}.trigger.tRoles: 包含无效 T 位置`);
        }
      }
      if (tr.ctRoles !== undefined) {
        if (!Array.isArray(tr.ctRoles) || !tr.ctRoles.every((r) => typeof r === 'string' && VALID_CT_ROLE_SET.has(r))) {
          errors.push(`${p}.trigger.ctRoles: 包含无效 CT 位置`);
        }
      }
      if (tr.teamTiers !== undefined) {
        if (!Array.isArray(tr.teamTiers) || !tr.teamTiers.every((t) => typeof t === 'string' && VALID_TEAM_TIER_SET.has(t))) {
          errors.push(`${p}.trigger.teamTiers: 包含无效战队级别`);
        }
      }
      if (tr.isIGL !== undefined && typeof tr.isIGL !== 'boolean') {
        errors.push(`${p}.trigger.isIGL: 必须为布尔值`);
      }
    }

    if (!isNonEmptyString(ev.textTemplate)) {
      errors.push(`${p}.textTemplate: 不能为空`);
    } else {
      validatePlaceholders(ev.textTemplate, `${p}.textTemplate`, errors);
    }

    if (ev.effects !== undefined) {
      validateEffects(ev.effects, `${p}.effects`, errors);
    }

    if (ev.communityQuotes !== undefined) {
      if (!Array.isArray(ev.communityQuotes)) {
        errors.push(`${p}.communityQuotes: 必须为字符串数组`);
      } else {
        for (let q = 0; q < ev.communityQuotes.length; q += 1) {
          const line = ev.communityQuotes[q];
          if (!isNonEmptyString(line)) {
            errors.push(`${p}.communityQuotes[${q}]: 不能为空`);
          } else {
            validatePlaceholders(line, `${p}.communityQuotes[${q}]`, errors);
          }
        }
      }
    }

    if (ev.choices !== undefined) {
      if (!Array.isArray(ev.choices) || ev.choices.length < 2) {
        errors.push(`${p}.choices: 若存在分支，至少需要 2 个选项`);
      } else {
        const choiceIds = new Set<string>();
        for (let c = 0; c < ev.choices.length; c += 1) {
          const choice = ev.choices[c];
          const cp = `${p}.choices[${c}]`;
          if (!isRecord(choice)) {
            errors.push(`${cp}: 必须为对象`);
            continue;
          }
          if (!isNonEmptyString(choice.id)) {
            errors.push(`${cp}.id: 不能为空`);
          } else if (choiceIds.has(choice.id)) {
            errors.push(`${cp}.id: 分支 ID "${choice.id}" 重复`);
          } else {
            choiceIds.add(choice.id);
          }
          if (!isNonEmptyString(choice.label)) {
            errors.push(`${cp}.label: 不能为空`);
          } else {
            validatePlaceholders(choice.label, `${cp}.label`, errors);
          }
          if (!isNonEmptyString(choice.outcomeText)) {
            errors.push(`${cp}.outcomeText: 不能为空`);
          } else {
            validatePlaceholders(choice.outcomeText, `${cp}.outcomeText`, errors);
          }
          if (
            typeof choice.autoWeight !== 'number' ||
            !Number.isFinite(choice.autoWeight) ||
            choice.autoWeight <= 0
          ) {
            errors.push(`${cp}.autoWeight: 必须大于 0`);
          }
          validateEffects(choice.effects, `${cp}.effects`, errors);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateAchievementsData(achievements: unknown): AdminValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(achievements) || achievements.length === 0) {
    return { ok: false, errors: ['achievements 必须为非空数组'] };
  }

  scanEmoji(achievements, 'achievements', errors);
  const seenIds = new Set<string>();
  const groupCounts = new Map<string, number>();

  for (let i = 0; i < achievements.length; i += 1) {
    const ach = achievements[i];
    const p = `achievements[${i}]`;
    if (!isRecord(ach)) {
      errors.push(`${p}: 必须为对象`);
      continue;
    }
    if (!isNonEmptyString(ach.id)) {
      errors.push(`${p}.id: 不能为空`);
    } else if (seenIds.has(ach.id)) {
      errors.push(`${p}.id: 重复的成就 ID "${ach.id}"`);
    } else {
      seenIds.add(ach.id);
    }
    if (!isNonEmptyString(ach.name)) errors.push(`${p}.name: 不能为空`);
    if (!isNonEmptyString(ach.desc)) errors.push(`${p}.desc: 不能为空`);
    if (ach.scope !== 'local' && ach.scope !== 'worldline') {
      errors.push(`${p}.scope: 必须为 local 或 worldline`);
    }
    if (ach.exclusiveGroup !== undefined) {
      if (!isNonEmptyString(ach.exclusiveGroup)) {
        errors.push(`${p}.exclusiveGroup: 若提供则不能为空字符串`);
      } else {
        groupCounts.set(ach.exclusiveGroup, (groupCounts.get(ach.exclusiveGroup) ?? 0) + 1);
      }
    }
  }

  for (const [group, count] of groupCounts.entries()) {
    if (count < 2) {
      errors.push(`achievements.exclusiveGroup "${group}": 互斥组至少需要 2 项成就`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateHistoricalEventsData(
  items: unknown,
  validTeamIds?: ReadonlySet<string>,
): AdminValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(items)) {
    return { ok: false, errors: ['historicalEvents 必须为数组'] };
  }

  scanEmoji(items, 'historicalEvents', errors);
  const seenIds = new Set<string>();

  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i];
    const p = `historicalEvents[${i}]`;
    if (!isRecord(entry)) {
      errors.push(`${p}: 必须为对象`);
      continue;
    }

    if (!isNonEmptyString(entry.id)) {
      errors.push(`${p}.id: 不能为空`);
    } else if (seenIds.has(entry.id)) {
      errors.push(`${p}.id: 重复的历史事件 ID "${entry.id}"`);
    } else {
      seenIds.add(entry.id);
    }

    if (
      typeof entry.year !== 'number' ||
      !Number.isInteger(entry.year) ||
      !VALID_YEAR_SET.has(entry.year)
    ) {
      errors.push(`${p}.year: 必须为 2014–2027 整数`);
    }
    if (
      typeof entry.month !== 'number' ||
      !Number.isInteger(entry.month) ||
      entry.month < 1 ||
      entry.month > 12
    ) {
      errors.push(`${p}.month: 必须为 1–12 整数`);
    }
    if (typeof entry.period !== 'string' || !VALID_PERIOD_SET.has(entry.period)) {
      errors.push(`${p}.period: 必须为 early / mid / late`);
    }
    if (typeof entry.scope !== 'string' || !VALID_HISTORICAL_SCOPE_SET.has(entry.scope)) {
      errors.push(`${p}.scope: 必须为 era_global 或 team_specific`);
    }

    if (entry.scope === 'team_specific') {
      if (
        !Array.isArray(entry.targetTeamIds) ||
        entry.targetTeamIds.length === 0 ||
        !entry.targetTeamIds.every((id) => isNonEmptyString(id))
      ) {
        errors.push(`${p}.targetTeamIds: team_specific 事件必须至少指定 1 支涉事战队`);
      } else if (validTeamIds) {
        for (const teamId of entry.targetTeamIds as string[]) {
          if (!validTeamIds.has(teamId)) {
            errors.push(`${p}.targetTeamIds: 未知战队 ID "${teamId}"`);
          }
        }
      }
    }

    if (!isNonEmptyString(entry.title)) errors.push(`${p}.title: 不能为空`);
    if (!isNonEmptyString(entry.involvedPrompt)) {
      errors.push(`${p}.involvedPrompt: 不能为空`);
    } else {
      validatePlaceholders(entry.involvedPrompt, `${p}.involvedPrompt`, errors);
    }
    if (!isNonEmptyString(entry.observerNewsText)) {
      errors.push(`${p}.observerNewsText: 不能为空`);
    } else {
      validatePlaceholders(entry.observerNewsText, `${p}.observerNewsText`, errors);
    }

    if (entry.sourceUrl !== undefined) {
      if (typeof entry.sourceUrl !== 'string' || !/^https?:\/\//.test(entry.sourceUrl)) {
        errors.push(`${p}.sourceUrl: 来源链接必须以 http:// 或 https:// 开头`);
      }
    }

    if (!Array.isArray(entry.involvedChoices) || entry.involvedChoices.length < 2) {
      errors.push(`${p}.involvedChoices: 至少需要 2 个涉事抉择选项`);
    } else {
      const choiceIds = new Set<string>();
      for (let c = 0; c < entry.involvedChoices.length; c += 1) {
        const choice = entry.involvedChoices[c];
        const cp = `${p}.involvedChoices[${c}]`;
        if (!isRecord(choice)) {
          errors.push(`${cp}: 必须为对象`);
          continue;
        }
        if (!isNonEmptyString(choice.id)) {
          errors.push(`${cp}.id: 不能为空`);
        } else if (choiceIds.has(choice.id)) {
          errors.push(`${cp}.id: 选项 ID "${choice.id}" 重复`);
        } else {
          choiceIds.add(choice.id);
        }
        if (!isNonEmptyString(choice.label)) {
          errors.push(`${cp}.label: 不能为空`);
        } else {
          validatePlaceholders(choice.label, `${cp}.label`, errors);
        }
        if (!isNonEmptyString(choice.resultText)) {
          errors.push(`${cp}.resultText: 不能为空`);
        } else {
          validatePlaceholders(choice.resultText, `${cp}.resultText`, errors);
        }
        if (
          typeof choice.autoWeight !== 'number' ||
          !Number.isFinite(choice.autoWeight) ||
          choice.autoWeight <= 0
        ) {
          errors.push(`${cp}.autoWeight: 必须大于 0`);
        }
        validateEffects(choice.effects, `${cp}.effects`, errors);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
