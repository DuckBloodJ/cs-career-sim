import { getTeamById } from '../engine';
import type { CareerState, HltvPersonalStatBar, HltvTop20PosterData } from '../types';
import { exportElementToPng } from '../utils/exportImage';

export interface CareerEndingMeta {
  isTimelineCap: boolean;
  badge: string;
  title: string;
  subtitle: string;
  accent: 'gold' | 'blue' | 'red';
}

export function getArchiveTeamMetaSafe(teamId: string): {
  name: string;
  shortName: string;
  countryCode: string;
} {
  try {
    const team = getTeamById(teamId);
    return { name: team.name, shortName: team.shortName, countryCode: team.countryCode };
  } catch {
    return {
      name: teamId,
      shortName: teamId.slice(0, 4).toUpperCase(),
      countryCode: 'EU',
    };
  }
}

/**
 * Piecewise-linear bar fill percentage anchored strictly at 50% for the stat's AVERAGE benchmark.
 * Values below average map [min, average] -> [8, 50]; values above map [average, max] -> [50, 100].
 */
export function computeStatBarPercent(stat: HltvPersonalStatBar): number {
  const { value, average, min, max } = stat;
  if (!Number.isFinite(value) || !Number.isFinite(average)) return 50;
  if (value === average) return 50;

  if (value < average) {
    const span = Math.max(0.0001, average - min);
    const ratio = Math.max(0, Math.min(1, (value - min) / span));
    return Math.round((8 + ratio * 42) * 10) / 10;
  }

  const span = Math.max(0.0001, max - average);
  const ratio = Math.max(0, Math.min(1, (value - average) / span));
  return Math.round((50 + ratio * 50) * 10) / 10;
}

export function buildTop20ExportFilename(poster: HltvTop20PosterData): string {
  return `hltv-top20-${poster.year}-rank${poster.rank}-${poster.playerId}`;
}

export async function exportTop20PosterNode(
  node: HTMLElement,
  poster: HltvTop20PosterData,
): Promise<string> {
  return exportElementToPng(node, buildTop20ExportFilename(poster), {
    backgroundColor: '#0c0d0f',
    pixelRatio: 2,
  });
}

export function resolveCareerEndingMeta(career: CareerState): CareerEndingMeta {
  const lastTeam = getArchiveTeamMetaSafe(career.currentTeamId);

  if (career.retirementReason === 'timeline_cap_2027') {
    if (career.activeLegendStatus === 'active_legend') {
      return {
        isTimelineCap: true,
        badge: '2027 TIMELINE CAP · ACTIVE LEGEND',
        title: '未完待续：现役封神',
        subtitle: `史实时间线推进至 2027 年底，${career.player.age} 岁的你仍以顶级统治力效力于 ${lastTeam.name}，传奇篇章尚未落幕。`,
        accent: 'gold',
      };
    }
    return {
      isTimelineCap: true,
      badge: '2027 TIMELINE CAP · RISING PROSPECT',
      title: '未完待续：未来可期',
      subtitle: `史实时间线推进至 2027 年底，${career.player.age} 岁的你依然身穿 ${lastTeam.name} 战袍征战一线，新的大赛周期仍在前方。`,
      accent: 'blue',
    };
  }

  switch (career.retirementReason) {
    case 'graceful_retirement':
      return {
        isTimelineCap: false,
        badge: 'GRACEFUL RETIREMENT',
        title: '体面挂鼠退役',
        subtitle: `在 ${career.player.age} 岁选择于 ${lastTeam.name} 主动卸下战袍，将高光与荣誉永久封存于职业档案。`,
        accent: 'gold',
      };
    case 'unemployed':
      return {
        isTimelineCap: false,
        badge: 'FREE AGENT EXIT',
        title: '合约到期告别赛场',
        subtitle: `休赛期未获任何职业战队报价，${career.player.age} 岁的你正式告别一线职业赛场。`,
        accent: 'blue',
      };
    case 'abrupt_vac':
      return {
        isTimelineCap: false,
        badge: 'ABRUPT EXIT · VAC',
        title: '突发 VAC 封禁终结',
        subtitle: `一纸突如其来的反作弊封禁令迫使职业生涯戛然而止，留下全网争议的未解悬案。`,
        accent: 'red',
      };
    case 'abrupt_switch_game':
      return {
        isTimelineCap: false,
        badge: 'ABRUPT EXIT · GAME SWITCH',
        title: '跨项目转瓦退役',
        subtitle: `宣布离开 CS 职业生态并转战新赛场，旧日战友与社区观众在评论区掀起热议。`,
        accent: 'blue',
      };
    case 'abrupt_matchfix':
      return {
        isTimelineCap: false,
        badge: 'ABRUPT EXIT · BAN',
        title: '假赛风波终身禁赛',
        subtitle: `受场外假赛调查实锤影响遭赛事方禁赛，职业生涯以最戏剧性的方式提前谢幕。`,
        accent: 'red',
      };
    default:
      return {
        isTimelineCap: false,
        badge: 'CAREER COMPLETE',
        title: '职业生涯定格',
        subtitle: `代表 ${lastTeam.name} 完成最后一役，职业生涯档案正式归档。`,
        accent: 'blue',
      };
  }
}

export function buildSummaryExportFilename(career: CareerState): string {
  return `cs-career-summary-${career.player.id}-${career.currentDate.year}`;
}

export async function exportSummaryCardNode(
  node: HTMLElement,
  career: CareerState,
): Promise<string> {
  return exportElementToPng(node, buildSummaryExportFilename(career), {
    backgroundColor: '#12161b',
    pixelRatio: 2,
  });
}
