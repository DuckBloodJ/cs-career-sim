import {
  ERA_END_YEAR,
  EVENTS,
  HIDDEN_TRAIT_THRESHOLDS,
  HISTORICAL_EVENTS,
  TALENTS,
  TEAMS,
  getEraByYear,
} from '../../data';
import {
  compareSimDate,
  evaluateTournamentEligibility,
  getTeamById,
  getTeamSnapshotForYear,
  interpolateTemplate,
} from '../../engine';
import type {
  CareerLogEntry,
  CareerState,
  CareerStepResult,
  HiddenTraitKey,
  HltvAnnualResult,
  PendingCareerDecision,
  Period,
  PlayerProfile,
  SimDate,
  TalentConfig,
} from '../../types';
import { GAME_VERSION_LABELS } from '../setupHelpers';

export const PERIOD_LABELS: Record<Period, string> = {
  early: '上旬',
  mid: '中旬',
  late: '下旬',
};

const HIDDEN_CATEGORY_LABELS: Record<HiddenTraitKey, string> = {
  potential: '潜力',
  attitude: '态度',
  aura: '流量',
  metaFit: 'CS2',
};

const TALENT_BY_ID = new Map(TALENTS.map((t) => [t.id, t]));
const EVENT_BY_ID = new Map(EVENTS.map((e) => [e.id, e]));
const HISTORICAL_BY_ID = new Map(HISTORICAL_EVENTS.map((e) => [e.id, e]));

export function formatCareerDate(date: SimDate): string {
  return `${date.year}.${String(date.month).padStart(2, '0')} ${PERIOD_LABELS[date.period]}`;
}

export function formatLogTimestamp(date: SimDate): string {
  return `${String(date.month).padStart(2, '0')}月${PERIOD_LABELS[date.period]}`;
}

export function getRatingColorClass(rating: number | null): string {
  if (rating === null) return 'text-[var(--text-secondary)]';
  if (rating >= 1.05) return 'text-[var(--accent-green)]';
  if (rating < 0.9) return 'text-[#e07070]';
  return 'text-[var(--text-primary)]';
}

export interface SidebarMetrics {
  dateLabel: string;
  eraLabel: string;
  yearRating: number | null;
  majorTitles: number;
  sTitles: number;
  bestHltvRank: number | null;
}

export function computeSidebarMetrics(
  career: CareerState,
  hltvHistory: readonly HltvAnnualResult[],
): SidebarMetrics {
  const era = getEraByYear(career.currentDate.year);
  const eraLabel = era ? `${GAME_VERSION_LABELS[era.gameVersion]} · ${era.inviteRule}` : 'CS2 · VRS';

  const currentYearMainEvents = career.tournaments.filter(
    (t) => t.year === career.currentDate.year && t.placement !== 'QualifierFailed',
  );
  let yearRating: number | null = null;
  if (currentYearMainEvents.length > 0) {
    const sum = currentYearMainEvents.reduce((acc, t) => acc + t.playerStats.rating, 0);
    yearRating = Math.round((sum / currentYearMainEvents.length) * 100) / 100;
  } else if (career.annualSummaries.length > 0) {
    const lastAnnual = career.annualSummaries[career.annualSummaries.length - 1]!;
    if (lastAnnual.tournamentsPlayed > 0) {
      yearRating = lastAnnual.avgRating;
    }
  } else if (career.recentRatings.length > 0) {
    const sum = career.recentRatings.reduce((acc, r) => acc + r, 0);
    yearRating = Math.round((sum / career.recentRatings.length) * 100) / 100;
  }

  let majorTitles = 0;
  let sTitles = 0;
  for (const t of career.tournaments) {
    if (t.placement !== '1st') continue;
    if (t.tier === 'MAJOR') {
      majorTitles += 1;
      sTitles += 1;
    } else if (t.tier === 'T1') {
      sTitles += 1;
    }
  }

  let bestHltvRank: number | null = null;
  for (const item of hltvHistory) {
    if (item.rank !== null && (bestHltvRank === null || item.rank < bestHltvRank)) {
      bestHltvRank = item.rank;
    }
  }

  return {
    dateLabel: formatCareerDate(career.currentDate),
    eraLabel,
    yearRating,
    majorTitles,
    sTitles,
    bestHltvRank,
  };
}

export interface HiddenTraitBadge {
  key: HiddenTraitKey;
  categoryLabel: string;
  label: string;
  isRare: boolean;
}

export function resolveHiddenTraits(player: PlayerProfile): HiddenTraitBadge[] {
  const keys: HiddenTraitKey[] = ['potential', 'attitude', 'aura', 'metaFit'];
  const badges: HiddenTraitBadge[] = [];

  for (const key of keys) {
    const raw = player.hidden[key];
    if (raw === null) continue;
    const tiers = HIDDEN_TRAIT_THRESHOLDS[key];
    const matched = tiers.find((t) => raw >= t.min && raw <= t.max) ?? tiers[tiers.length - 1];
    if (!matched) continue;
    badges.push({
      key,
      categoryLabel: HIDDEN_CATEGORY_LABELS[key],
      label: matched.label,
      isRare: Boolean(matched.isRare),
    });
  }

  return badges;
}

export function resolvePlayerTalents(talentIds: readonly string[]): TalentConfig[] {
  return talentIds
    .map((id) => TALENT_BY_ID.get(id))
    .filter((t): t is TalentConfig => Boolean(t));
}

export interface NextNodePreview {
  tag: string;
  title: string;
  detail: string;
  accent: 'gold' | 'blue' | 'muted' | 'red';
}

export function getNextNodePreview(career: CareerState): NextNodePreview {
  if (career.status === 'finished') {
    return {
      tag: 'END',
      title: '职业生涯已结束',
      detail: '前往结算档案查看生涯定格',
      accent: 'gold',
    };
  }

  if (career.pendingDecision) {
    return {
      tag: 'CHOICE',
      title: '等待重大命运抉择',
      detail: '请选择去留或战术方向以继续推进',
      accent: 'gold',
    };
  }

  if (career.activeFinal) {
    return {
      tag: career.activeFinal.format,
      title: career.activeFinal.tournamentName,
      detail: '顶级大赛总决赛进行中',
      accent: 'gold',
    };
  }

  const era = getEraByYear(career.currentDate.year);
  if (!era) {
    return {
      tag: '2027 CAP',
      title: '2027 赛季终点结算',
      detail: '抵达史实时间线上限',
      accent: 'gold',
    };
  }

  const team = getTeamById(career.currentTeamId);
  const teamSnap = getTeamSnapshotForYear(career.currentTeamId, era.year);
  const recentAvg =
    career.recentRatings.length > 0
      ? career.recentRatings.reduce((acc, r) => acc + r, 0) / career.recentRatings.length
      : 1.0;

  for (const tournament of era.schedule) {
    const tDate: SimDate = { year: era.year, month: tournament.month, period: tournament.period };
    if (compareSimDate(tDate, career.currentDate) <= 0) continue;

    const entryMode = evaluateTournamentEligibility(team, teamSnap, era, tournament, recentAvg);
    if (entryMode === 'direct_invite' || entryMode === 'qualifier') {
      const entryText = entryMode === 'direct_invite' ? '正赛直邀' : '地区预选赛';
      return {
        tag: tournament.tier,
        title: tournament.name,
        detail: `${era.year}年${tournament.month}月${PERIOD_LABELS[tournament.period]} · ${entryText}`,
        accent: tournament.lodLevel === 3 ? 'gold' : tournament.lodLevel === 2 ? 'blue' : 'muted',
      };
    }
  }

  if (career.currentDate.year >= ERA_END_YEAR) {
    return {
      tag: '2027 CAP',
      title: '2027 赛季收官定格',
      detail: '完成最后年度统计并触发“未完待续”现役结算',
      accent: 'gold',
    };
  }

  return {
    tag: 'ANNUAL',
    title: `${career.currentDate.year} 年度总结与 HLTV TOP 20`,
    detail: '赛季结账、休赛期转会与年度排名评定',
    accent: 'blue',
  };
}

export function interpolateDecisionPrompt(
  decision: PendingCareerDecision,
  career: CareerState,
): string {
  const team = getTeamById(career.currentTeamId);
  const snap = getTeamSnapshotForYear(career.currentTeamId, career.currentDate.year);
  const teammate =
    snap.coreRoster.find((name) => name.toLowerCase() !== career.player.id.toLowerCase()) ??
    snap.coreRoster[0];
  const rating =
    career.recentRatings.length > 0
      ? career.recentRatings.reduce((acc, r) => acc + r, 0) / career.recentRatings.length
      : 1.0;

  return interpolateTemplate(decision.title, {
    id: career.player.id,
    team: team.name,
    teammate,
    rating,
  });
}

export interface DestinyWheelOption {
  label: string;
  weight?: number;
  isSelected?: boolean;
}

export interface DestinyTurnHighlight {
  id: string;
  kind: 'career_event' | 'historical_event' | 'transfer';
  tag: string;
  label: string;
  prompt: string;
  options: DestinyWheelOption[];
  decoys: string[];
  finalText: string;
  accent: 'gold' | 'blue';
}

export function extractDestinyHighlight(
  prevCareer: CareerState,
  result: CareerStepResult,
): DestinyTurnHighlight | null {
  if (prevCareer.modeConfig.mode !== 'destiny') return null;

  const prevTeam = getTeamById(prevCareer.currentTeamId);
  const recentAvg =
    prevCareer.recentRatings.length > 0
      ? prevCareer.recentRatings.reduce((acc, r) => acc + r, 0) / prevCareer.recentRatings.length
      : 1.0;

  // 1. Involved historical event auto-resolved via weighted wheel
  const histGap = result.gapEvents.find(
    (g) => g.historical?.mode === 'involved' && Boolean(g.choiceId),
  );
  if (histGap && histGap.historical && histGap.choiceId) {
    const histCfg = HISTORICAL_BY_ID.get(histGap.eventId);
    const chosen = histCfg?.involvedChoices.find((c) => c.id === histGap.choiceId);
    const finalText = chosen?.label ?? histGap.historical.title;
    const options: DestinyWheelOption[] = histCfg
      ? histCfg.involvedChoices.map((c) => ({
          label: c.label,
          weight: c.autoWeight,
          isSelected: c.id === histGap.choiceId,
        }))
      : [
          { label: finalText, isSelected: true },
          { label: '按兵不动等待局势明朗', isSelected: false },
        ];
    const otherLabels = options.filter((o) => !o.isSelected).map((o) => o.label);
    const decoys =
      otherLabels.length > 0 ? [...otherLabels, finalText] : ['保守观望', '临场应变', finalText];
    const promptSource = histCfg?.involvedPrompt ?? histGap.historical.text;
    const prompt = interpolateTemplate(promptSource, {
      id: prevCareer.player.id,
      team: prevTeam.name,
      rating: recentAvg,
    });

    return {
      id: `hist_${histGap.eventId}_${histGap.date.year}_${histGap.date.month}`,
      kind: 'historical_event',
      tag: 'HISTORICAL FATE',
      label: histGap.historical.title,
      prompt,
      options,
      decoys,
      finalText,
      accent: 'gold',
    };
  }

  // 2. Multi-choice career_turn event auto-resolved via weighted wheel
  const turnGap = result.gapEvents.find((g) => Boolean(g.choiceId));
  if (turnGap && turnGap.choiceId) {
    const ev = EVENT_BY_ID.get(turnGap.eventId);
    const chosen = ev?.choices?.find((c) => c.id === turnGap.choiceId);
    if (ev && chosen) {
      const options: DestinyWheelOption[] = (ev.choices ?? []).map((c) => ({
        label: c.label,
        weight: c.autoWeight,
        isSelected: c.id === chosen.id,
      }));
      const otherLabels = options.filter((o) => !o.isSelected).map((o) => o.label);
      const decoys =
        otherLabels.length >= 2
          ? [...otherLabels, chosen.label]
          : [otherLabels[0] ?? '保守观望', '权衡利弊', '团队沟通', chosen.label];
      const prompt = interpolateTemplate(ev.textTemplate, {
        id: prevCareer.player.id,
        team: prevTeam.name,
        rating: recentAvg,
      });

      return {
        id: `${turnGap.eventId}_${turnGap.date.year}_${turnGap.date.month}`,
        kind: 'career_event',
        tag: 'DESTINY TURN',
        label: '命运分支转盘',
        prompt,
        options,
        decoys,
        finalText: chosen.label,
        accent: 'gold',
      };
    }
  }

  // 3. Automatic transfer moved the player to a new club
  if (result.state.currentTeamId !== prevCareer.currentTeamId) {
    const nextTeam = getTeamById(result.state.currentTeamId);
    const targetYear = result.state.currentDate.year;
    const rivalClubs = TEAMS.filter(
      (t) =>
        t.id !== prevTeam.id &&
        t.id !== nextTeam.id &&
        t.snapshots.some((s) => targetYear >= s.years[0] && targetYear <= s.years[1]),
    )
      .slice(0, 2)
      .map((t) => `加盟 ${t.name}`);

    const finalText = `加盟 ${nextTeam.name}`;
    const candidateLabels = [`续约 ${prevTeam.name}`, finalText, ...rivalClubs];
    const options: DestinyWheelOption[] = candidateLabels.map((label) => ({
      label,
      isSelected: label === finalText,
    }));

    return {
      id: `transfer_${targetYear}_${nextTeam.id}`,
      kind: 'transfer',
      tag: 'TRANSFER ROLL',
      label: '休赛期转会转盘',
      prompt: `${prevTeam.name} 合同节点已至，转会市场正在抽取新东家。`,
      options,
      decoys: [`续约 ${prevTeam.name}`, ...rivalClubs, '试训国际纵队', '本土战队报价'],
      finalText,
      accent: 'blue',
    };
  }

  return null;
}

export type AutoPlayMode = 'paused' | '1x' | '2x';

export const AUTO_PLAY_INTERVAL_MS = {
  '1x': 1600,
  '2x': 800,
  skip: 160,
} as const;

export function getAutoPlayMode(autoPlay: boolean, playbackSpeed: 1 | 2): AutoPlayMode {
  if (!autoPlay) return 'paused';
  return playbackSpeed === 2 ? '2x' : '1x';
}

export function getAutoPlayDelayMs(playbackSpeed: 1 | 2, skipAnimations: boolean): number {
  if (skipAnimations) return AUTO_PLAY_INTERVAL_MS.skip;
  return playbackSpeed === 2 ? AUTO_PLAY_INTERVAL_MS['2x'] : AUTO_PLAY_INTERVAL_MS['1x'];
}

export function isSecondaryTimelineEntry(entry: CareerLogEntry): boolean {
  return entry.kind === 'gap_event';
}

export function getLogBadgeLabel(entry: CareerLogEntry): string {
  if (entry.kind === 'hltv_top20') return 'HLTV TOP 20';
  if (entry.kind === 'annual_review') return '年度总结';
  if (entry.kind === 'career_end') return '生涯定格';
  if (entry.kind === 'qualifier_failed') return '预选出局';
  if (entry.severity === 'major') return 'MAJOR / 殿堂';
  if (entry.severity === 't1') return 'T1 大赛';
  if (entry.severity === 'negative') return '低迷警示';
  if (entry.severity === 't2') return 'T2 赛事';
  return '赛场动态';
}
