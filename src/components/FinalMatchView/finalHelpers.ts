import { getTeamById } from '../../engine';
import type {
  FinalMapResult,
  FinalMatchSession,
  FinalPlayByPlayEntry,
  FormBranch,
  FormTier,
  ScoreboardPlayerLine,
} from '../../types';

export type ScoreboardTabKey = 'all' | `map-${number}`;

export interface BroadcastDisplayState {
  scoreA: number;
  scoreB: number;
  statusTag: string;
  subtitle: string;
  isLiveMap: boolean;
  isCompleted: boolean;
}

export function getSeriesPipCount(format: 'BO3' | 'BO5'): number {
  return format === 'BO5' ? 3 : 2;
}

export function getTeamMetaSafe(teamId: string): { shortName: string; countryCode: string } {
  try {
    const team = getTeamById(teamId);
    return { shortName: team.shortName, countryCode: team.countryCode };
  } catch {
    return {
      shortName: teamId.slice(0, 4).toUpperCase(),
      countryCode: 'EU',
    };
  }
}

export function formatPhaseLabel(phase: 'half1' | 'half2' | 'overtime' | 'tactics'): string {
  switch (phase) {
    case 'half1':
      return '上半场';
    case 'half2':
      return '下半场';
    case 'overtime':
      return '加时赛';
    case 'tactics':
      return '战术暂停';
  }
}

export function buildBroadcastDisplay(session: FinalMatchSession): BroadcastDisplayState {
  if (session.status === 'completed') {
    const lastMap = session.completedMaps[session.completedMaps.length - 1];
    const winnerName =
      session.winnerTeamId === session.teamAId ? session.teamAName : session.teamBName;
    return {
      scoreA: session.seriesScoreA,
      scoreB: session.seriesScoreB,
      statusTag: 'FINAL',
      subtitle: lastMap
        ? `${winnerName} 夺得总冠军 · 决胜图 ${lastMap.map} (${lastMap.scoreA}:${lastMap.scoreB})`
        : `${winnerName} 夺得总冠军`,
      isLiveMap: false,
      isCompleted: true,
    };
  }

  if (session.currentMap) {
    const m = session.currentMap;
    const phaseText =
      m.phase === 'overtime'
        ? `加时赛 OT${Math.max(1, m.overtimeCount + 1)}`
        : m.phase === 'half2'
          ? '下半场'
          : '上半场';
    return {
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      statusTag: 'LIVE',
      subtitle: `MAP ${m.order} · ${m.map} · ${phaseText}`,
      isLiveMap: true,
      isCompleted: false,
    };
  }

  const nextMap = session.veto.maps[session.currentMapIndex];
  const prevMap = session.completedMaps[session.completedMaps.length - 1];
  if (prevMap && nextMap) {
    return {
      scoreA: prevMap.scoreA,
      scoreB: prevMap.scoreB,
      statusTag: `MAP ${prevMap.order} END`,
      subtitle: `${prevMap.map} 已完赛 · 即将进入 MAP ${nextMap.order} ${nextMap.map}`,
      isLiveMap: false,
      isCompleted: false,
    };
  }

  return {
    scoreA: 0,
    scoreB: 0,
    statusTag: 'PRE-MATCH',
    subtitle: nextMap
      ? `BP 已锁定 · 即将开启 MAP ${nextMap.order} ${nextMap.map}`
      : '等待总决赛开赛',
    isLiveMap: false,
    isCompleted: false,
  };
}

export interface MapHalfSegments {
  half1A: number;
  half1B: number;
  half2A: number;
  half2B: number;
  overtimeA: number;
  overtimeB: number;
  hasOvertime: boolean;
}

export function getMapHalfSegments(map: FinalMapResult): MapHalfSegments {
  return {
    half1A: map.half1A,
    half1B: map.half1B,
    half2A: map.half2A,
    half2B: map.half2B,
    overtimeA: map.overtimeA,
    overtimeB: map.overtimeB,
    hasOvertime: map.overtimeA > 0 || map.overtimeB > 0,
  };
}

export interface FormRosterEntry {
  playerId: string;
  name: string;
  teamId: string;
  teamName: string;
  isPlayer: boolean;
  tier: FormTier;
  branch: FormBranch;
}

export interface FormAlertCallout {
  playerId: string;
  name: string;
  teamName: string;
  branch: 'life_game' | 'soft_foot';
  tier: FormTier;
  text: string;
}

export interface FinalFormSnapshot {
  mapLabel: string;
  teamA: FormRosterEntry[];
  teamB: FormRosterEntry[];
  alerts: FormAlertCallout[];
}

export function extractFormSnapshot(session: FinalMatchSession): FinalFormSnapshot | null {
  if (session.currentMap) {
    const cm = session.currentMap;
    const teamA: FormRosterEntry[] = session.rosterA.map((member, idx) => {
      const form = member.isPlayer
        ? cm.playerForm
        : (cm.teammateForms[idx - 1] ?? { tier: 'B' as FormTier, branch: 'normal' as FormBranch });
      return {
        playerId: member.playerId,
        name: member.name,
        teamId: session.teamAId,
        teamName: session.teamAName,
        isPlayer: member.isPlayer,
        tier: form.tier,
        branch: form.branch,
      };
    });

    const teamB: FormRosterEntry[] = session.rosterB.map((member, idx) => {
      const form = cm.opponentForms[idx] ?? {
        tier: 'B' as FormTier,
        branch: 'normal' as FormBranch,
      };
      return {
        playerId: member.playerId,
        name: member.name,
        teamId: session.teamBId,
        teamName: session.teamBName,
        isPlayer: false,
        tier: form.tier,
        branch: form.branch,
      };
    });

    return {
      mapLabel: `MAP ${cm.order} · ${cm.map}`,
      teamA,
      teamB,
      alerts: buildFormAlerts([...teamA, ...teamB]),
    };
  }

  const lastCompleted = session.completedMaps[session.completedMaps.length - 1];
  if (!lastCompleted) return null;

  const toEntry = (line: ScoreboardPlayerLine): FormRosterEntry => ({
    playerId: line.playerId,
    name: line.name,
    teamId: line.teamId,
    teamName: line.teamId === session.teamAId ? session.teamAName : session.teamBName,
    isPlayer: line.isPlayer,
    tier: line.formTier,
    branch: line.formBranch,
  });

  const teamA = lastCompleted.playerStats
    .filter((l) => l.teamId === session.teamAId)
    .map(toEntry);
  const teamB = lastCompleted.playerStats
    .filter((l) => l.teamId === session.teamBId)
    .map(toEntry);

  return {
    mapLabel: `MAP ${lastCompleted.order} · ${lastCompleted.map}`,
    teamA,
    teamB,
    alerts: buildFormAlerts([...teamA, ...teamB]),
  };
}

function buildFormAlerts(entries: readonly FormRosterEntry[]): FormAlertCallout[] {
  const alerts: FormAlertCallout[] = [];
  for (const entry of entries) {
    if (entry.branch === 'life_game') {
      alerts.push({
        playerId: entry.playerId,
        name: entry.name,
        teamName: entry.teamName,
        branch: 'life_game',
        tier: entry.tier,
        text: `${entry.name} (${entry.teamName}) 触发 Life Game 爆种，进入 S 级超神状态`,
      });
    } else if (entry.branch === 'soft_foot') {
      alerts.push({
        playerId: entry.playerId,
        name: entry.name,
        teamName: entry.teamName,
        branch: 'soft_foot',
        tier: entry.tier,
        text: `${entry.name} (${entry.teamName}) 大赛状态低迷，陷入 C 级软脚波动`,
      });
    }
  }
  return alerts;
}

export interface PlayByPlayFeedItem extends FinalPlayByPlayEntry {
  key: string;
  mapOrder: number;
}

export function collectPlayByPlayFeed(session: FinalMatchSession): PlayByPlayFeedItem[] {
  const chronological: PlayByPlayFeedItem[] = [];
  for (const map of session.completedMaps) {
    map.playByPlay.forEach((entry, idx) => {
      chronological.push({
        ...entry,
        key: `m${map.order}_${entry.phase}_${idx}`,
        mapOrder: map.order,
      });
    });
  }
  if (session.currentMap) {
    const cm = session.currentMap;
    cm.playByPlay.forEach((entry, idx) => {
      chronological.push({
        ...entry,
        key: `m${cm.order}_${entry.phase}_${idx}`,
        mapOrder: cm.order,
      });
    });
  }
  return chronological.reverse();
}

export interface ScoreboardDisplayRow {
  playerId: string;
  name: string;
  countryCode: string;
  teamId: string;
  isPlayer: boolean;
  hasStats: boolean;
  kills: number;
  deaths: number;
  roundSwing: number;
  adr: number;
  kast: number;
  rating: number;
}

export interface ScoreboardTabOption {
  key: ScoreboardTabKey;
  label: string;
  mapOrder: number | null;
}

export function buildScoreboardTabs(session: FinalMatchSession): ScoreboardTabOption[] {
  const tabs: ScoreboardTabOption[] = [{ key: 'all', label: 'All maps', mapOrder: null }];
  for (const map of session.completedMaps) {
    tabs.push({
      key: `map-${map.order}`,
      label: `Map ${map.order} · ${map.map}`,
      mapOrder: map.order,
    });
  }
  return tabs;
}

export interface ScoreboardDataset {
  teamA: ScoreboardDisplayRow[];
  teamB: ScoreboardDisplayRow[];
  isPendingStats: boolean;
  scoreLabelA: string;
  scoreLabelB: string;
  contextLabel: string;
}

function toDisplayRow(line: ScoreboardPlayerLine): ScoreboardDisplayRow {
  return {
    playerId: line.playerId,
    name: line.name,
    countryCode: line.countryCode,
    teamId: line.teamId,
    isPlayer: line.isPlayer,
    hasStats: true,
    kills: line.kills,
    deaths: line.deaths,
    roundSwing: line.roundSwing,
    adr: line.adr,
    kast: line.kast,
    rating: line.rating,
  };
}

function sortTeamRows(rows: ScoreboardDisplayRow[]): ScoreboardDisplayRow[] {
  return [...rows].sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.kills - b.deaths - (a.kills - a.deaths);
  });
}

export function buildScoreboardDataset(
  session: FinalMatchSession,
  tab: ScoreboardTabKey,
): ScoreboardDataset {
  const selectedMap =
    tab === 'all'
      ? null
      : (session.completedMaps.find((m) => `map-${m.order}` === tab) ?? null);

  const sourceLines = selectedMap ? selectedMap.playerStats : session.allMapsStats;

  if (sourceLines.length === 0) {
    const emptyRow = (
      m: { playerId: string; name: string; countryCode: string; isPlayer: boolean },
      teamId: string,
    ): ScoreboardDisplayRow => ({
      playerId: m.playerId,
      name: m.name,
      countryCode: m.countryCode,
      teamId,
      isPlayer: m.isPlayer,
      hasStats: false,
      kills: 0,
      deaths: 0,
      roundSwing: 0,
      adr: 0,
      kast: 0,
      rating: 0,
    });

    return {
      teamA: session.rosterA.map((m) => emptyRow(m, session.teamAId)),
      teamB: session.rosterB.map((m) => emptyRow(m, session.teamBId)),
      isPendingStats: true,
      scoreLabelA: String(session.seriesScoreA),
      scoreLabelB: String(session.seriesScoreB),
      contextLabel: '首张地图完赛后生成 10 人数据统计',
    };
  }

  const teamA = sortTeamRows(
    sourceLines.filter((l) => l.teamId === session.teamAId).map(toDisplayRow),
  );
  const teamB = sortTeamRows(
    sourceLines.filter((l) => l.teamId === session.teamBId).map(toDisplayRow),
  );

  if (selectedMap) {
    return {
      teamA,
      teamB,
      isPendingStats: false,
      scoreLabelA: String(selectedMap.scoreA),
      scoreLabelB: String(selectedMap.scoreB),
      contextLabel: `Map ${selectedMap.order} · ${selectedMap.map}`,
    };
  }

  return {
    teamA,
    teamB,
    isPendingStats: false,
    scoreLabelA: String(session.seriesScoreA),
    scoreLabelB: String(session.seriesScoreB),
    contextLabel: `All maps (${session.completedMaps.length} 图汇总)`,
  };
}

export function formatRoundSwing(swing: number): string {
  const sign = swing > 0 ? '+' : '';
  return `${sign}${swing.toFixed(2)}%`;
}

export function getSwingColorClass(swing: number): string {
  if (swing > 0) return 'text-[var(--accent-green)]';
  if (swing < 0) return 'text-[#e07070]';
  return 'text-[var(--text-secondary)]';
}

export function getNextActionLabel(session: FinalMatchSession): string {
  if (session.status === 'completed') return '决赛已结束';
  if (!session.currentMap) {
    return `开始第 ${session.currentMapIndex + 1} 图`;
  }
  if (session.currentMap.phase === 'overtime') {
    return '推进加时决战';
  }
  if (session.currentMap.phase === 'half2') {
    return '推进下半场';
  }
  return '推进上半场';
}
