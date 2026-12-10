import type {
  AdminCategory,
  AdminDatasetPayload,
  HistoricalEventsUpdatePayload,
  MemesAchievementsUpdatePayload,
  ScheduleTeamsUpdatePayload,
} from '../../admin/adminSchema';
import type {
  CareerSealTier,
  CooldownPolicy,
  EventCategory,
  MatchNarrativeTone,
  NarrativeTemplatesData,
  Period,
  TournamentFormat,
} from '../../types';

export interface AdminSaveResponse {
  ok: boolean;
  writtenFiles?: string[];
  errors?: string[];
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`服务端返回非 JSON 响应 (HTTP ${res.status})`);
  }
}

export async function fetchAdminDataset(): Promise<AdminDatasetPayload> {
  const res = await fetch('/api/admin/data', { cache: 'no-store' });
  const data = await parseJsonResponse<AdminDatasetPayload & { errors?: string[] }>(res);
  if (!res.ok) {
    throw new Error(data.errors?.join('; ') || `加载数据失败 (HTTP ${res.status})`);
  }
  return data;
}

export async function saveAdminCategory(
  category: 'schedule-teams',
  payload: ScheduleTeamsUpdatePayload,
): Promise<AdminSaveResponse>;
export async function saveAdminCategory(
  category: 'memes-achievements',
  payload: MemesAchievementsUpdatePayload,
): Promise<AdminSaveResponse>;
export async function saveAdminCategory(
  category: 'historical-events',
  payload: HistoricalEventsUpdatePayload,
): Promise<AdminSaveResponse>;
export async function saveAdminCategory(
  category: AdminCategory,
  payload:
    | ScheduleTeamsUpdatePayload
    | MemesAchievementsUpdatePayload
    | HistoricalEventsUpdatePayload,
): Promise<AdminSaveResponse> {
  const res = await fetch(`/api/admin/data/${category}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AdminSaveResponse>(res);
}

// Shared workbench styling tokens (system.md: 0px sharp corners, borders-only, inset inputs)
export const INPUT_CLS =
  'h-8 w-full border border-[var(--border-strong)] bg-[var(--bg-base)] px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[border-color] duration-150 hover:border-[var(--accent-blue)]/70';

export const TEXTAREA_CLS =
  'w-full border border-[var(--border-strong)] bg-[var(--bg-base)] px-2.5 py-2 text-[12px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[border-color] duration-150 hover:border-[var(--accent-blue)]/70';

export const SELECT_CLS =
  'h-8 w-full border border-[var(--border-strong)] bg-[var(--bg-base)] px-2 text-[12px] text-[var(--text-primary)] transition-[border-color] duration-150 hover:border-[var(--accent-blue)]/70';

export const LABEL_CLS =
  'block text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]';

export const BTN_PRIMARY_CLS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 border border-[var(--accent-blue)] bg-[#2e689b] px-3 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.98] disabled:opacity-45';

export const BTN_SECONDARY_CLS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[transform,background-color,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.98] disabled:opacity-45';

export const BTN_DANGER_CLS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1 border border-[var(--accent-red)]/80 bg-[var(--bg-base)] px-2.5 text-[12px] font-medium text-[#e07070] transition-[transform,background-color,border-color] duration-150 hover:bg-[var(--accent-red)]/20 active:scale-[0.98] disabled:opacity-45';

export const FORMAT_LABELS: Record<TournamentFormat, string> = {
  swiss: '瑞士轮 (swiss)',
  gsl_groups: 'GSL 小组赛 (gsl_groups)',
  double_elim: '全程双败 (double_elim)',
  single_elim: '全程单败 (single_elim)',
  round_robin: '循环小组 (round_robin)',
  play_in_gsl: 'Play-In + GSL (play_in_gsl)',
};

export const PERIOD_LABELS: Record<Period, string> = {
  early: '上旬',
  mid: '中旬',
  late: '下旬',
};

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  cs_lore: 'CS 梗 / 文化',
  esports_meme: '电竞名场面',
  regional: '赛区特色',
  internet: '社区整活',
  career_turn: '生涯抉择分支',
};

export const COOLDOWN_POLICY_LABELS: Record<CooldownPolicy, string> = {
  ONCE_PER_CAREER: '每生涯限 1 次',
  COOLDOWN_YEARS: '按年冷却',
  REPEATABLE: '可重复触发',
};

export interface NarrativeBucketDescriptor {
  id: string;
  group: '赛场战报' | '社区热评' | '生涯墓志铭';
  label: string;
  read: (n: NarrativeTemplatesData) => string[];
  write: (n: NarrativeTemplatesData, nextLines: string[]) => NarrativeTemplatesData;
}

const MATCH_REPORT_LABELS: Record<MatchNarrativeTone, string> = {
  normal_win: '常规取胜 (normal_win)',
  life_game: '生涯爆种 (life_game)',
  soft_foot: '软脚低迷 (soft_foot)',
  empty_frag_loss: '高分空砍 (empty_frag_loss)',
};

const QUOTE_BUCKET_LABELS: Record<keyof NarrativeTemplatesData['communityQuotes'], string> = {
  lifeGame: '爆种吹捧 (lifeGame)',
  highAuraSoftFoot: '高流量软脚 (highAuraSoftFoot)',
  lowAuraSoftFoot: '低流量软脚 (lowAuraSoftFoot)',
  neutralSoftFoot: '普通软脚 (neutralSoftFoot)',
  emptyFragLoss: '空砍惋惜 (emptyFragLoss)',
  normalWin: '常规胜场 (normalWin)',
  normalLoss: '常规败场 (normalLoss)',
  iglPraise: '指挥好评 (iglPraise)',
  iglBlame: '指挥背锅 (iglBlame)',
  pensionGrind: '老兵养老 (pensionGrind)',
};

const EPITAPH_LABELS: Record<CareerSealTier, string> = {
  GOAT: 'GOAT',
  'HALL OF FAME': 'HALL OF FAME',
  'TOP TIER LEGEND': 'TOP TIER LEGEND',
  'STAR PRO': 'STAR PRO',
  JOURNEYMAN: 'JOURNEYMAN',
  'BENCH WARMER': 'BENCH WARMER',
};

export const NARRATIVE_BUCKETS: readonly NarrativeBucketDescriptor[] = [
  ...(Object.keys(MATCH_REPORT_LABELS) as MatchNarrativeTone[]).map((key) => ({
    id: `matchReports.${key}`,
    group: '赛场战报' as const,
    label: MATCH_REPORT_LABELS[key],
    read: (n: NarrativeTemplatesData) => n.matchReports[key],
    write: (n: NarrativeTemplatesData, nextLines: string[]) => ({
      ...n,
      matchReports: { ...n.matchReports, [key]: nextLines },
    }),
  })),
  {
    id: 'normalLoss',
    group: '赛场战报',
    label: '常规出局 (normalLoss)',
    read: (n) => n.normalLoss,
    write: (n, nextLines) => ({ ...n, normalLoss: nextLines }),
  },
  {
    id: 'qualifierFailed',
    group: '赛场战报',
    label: '预选出局 (qualifierFailed)',
    read: (n) => n.qualifierFailed,
    write: (n, nextLines) => ({ ...n, qualifierFailed: nextLines }),
  },
  ...(
    Object.keys(QUOTE_BUCKET_LABELS) as Array<keyof NarrativeTemplatesData['communityQuotes']>
  ).map((key) => ({
    id: `communityQuotes.${key}`,
    group: '社区热评' as const,
    label: QUOTE_BUCKET_LABELS[key],
    read: (n: NarrativeTemplatesData) => n.communityQuotes[key],
    write: (n: NarrativeTemplatesData, nextLines: string[]) => ({
      ...n,
      communityQuotes: { ...n.communityQuotes, [key]: nextLines },
    }),
  })),
  ...(Object.keys(EPITAPH_LABELS) as CareerSealTier[]).map((key) => ({
    id: `epitaphs.${key}`,
    group: '生涯墓志铭' as const,
    label: EPITAPH_LABELS[key],
    read: (n: NarrativeTemplatesData) => n.epitaphs[key],
    write: (n: NarrativeTemplatesData, nextLines: string[]) => ({
      ...n,
      epitaphs: { ...n.epitaphs, [key]: nextLines },
    }),
  })),
];

export function splitCommaList(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function splitLineList(raw: string): string[] {
  return raw
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function nextUniqueId(prefix: string, existingIds: Iterable<string>): string {
  const used = new Set(existingIds);
  let seq = used.size + 1;
  while (used.has(`${prefix}_${seq}`)) {
    seq += 1;
  }
  return `${prefix}_${seq}`;
}

export function parseEffectValue(raw: string): number | boolean | string {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  return trimmed;
}

export function sortScheduleChronologically<T extends { month: number; period: Period }>(
  schedule: readonly T[],
): T[] {
  const rank: Record<Period, number> = { early: 0, mid: 1, late: 2 };
  return [...schedule].sort((a, b) => a.month * 3 + rank[a.period] - (b.month * 3 + rank[b.period]));
}
