import { IGL_MODIFIER, TEAMS, getEraByYear } from '../data';
import type {
  EraYearConfig,
  FinalMapInProgress,
  FinalMapResult,
  FinalMatchSession,
  FinalPlayByPlayEntry,
  FinalTacticalOption,
  FormSample,
  GameVersion,
  MapVetoResult,
  MapVetoStep,
  ModeConfig,
  PendingFinalTacticalDecision,
  PlayerMatchStats,
  PlayerProfile,
  ScoreboardPlayerLine,
  StagePlayResult,
  TeamConfig,
  TeamSnapshot,
  TournamentFormat,
  TournamentPlacement,
  TournamentRecord,
  TournamentScheduleItem,
  VetoedMap,
} from '../types';
import { type Rng, weightedPick } from './prng';
import {
  RATING_MAX,
  RATING_MIN,
  calculateBasePower,
  calculateIglCommsBonus,
  calculatePlayerRating,
  clamp,
  derivePlayerMatchStats,
  round1,
  round2,
  sampleFormMultiplier,
  sampleStandardNormal,
  sumTalentHook,
} from './ratingEngine';

export const WIN_PROB_MIN = 0.06;
export const WIN_PROB_MAX = 0.94;

/**
 * Resolves explicit tournament format with V2_SPEC §0.1 fallback for unannotated era schedules:
 * Major >= 2017 -> 'swiss', otherwise 'gsl_groups'.
 */
export function resolveTournamentFormat(
  tournament: Pick<TournamentScheduleItem, 'format' | 'tier'>,
  year: number,
): TournamentFormat {
  if (tournament.format) return tournament.format;
  return tournament.tier === 'MAJOR' && year >= 2017 ? 'swiss' : 'gsl_groups';
}

/**
 * Maps tournament placement + format to accurate Chinese elimination stage copy.
 * Guarantees Swiss / Double-Elim / Single-Elim / Round-Robin exits never collapse into "小组赛出局".
 */
export function getTournamentPlacementLabel(
  record: Pick<
    TournamentRecord,
    'placement' | 'format' | 'tier' | 'year' | 'stagesPlayed' | 'playerStats'
  >,
): string {
  switch (record.placement) {
    case '1st':
      return '冠军';
    case '2nd':
      return '亚军';
    case '3rd-4th':
      return '四强';
    case '5th-8th':
      return '八强';
    case 'QualifierFailed':
      return '预选出局';
    case 'GroupStage': {
      const format = resolveTournamentFormat(
        { format: record.format, tier: record.tier },
        record.year,
      );
      if (format === 'swiss') {
        const lastStage = record.stagesPlayed[record.stagesPlayed.length - 1];
        if ((lastStage && lastStage.scoreFor >= 1) || record.playerStats.rating >= 1.0) {
          return '瑞士轮 2-3 止步';
        }
        if (record.playerStats.rating >= 0.82) {
          return '瑞士轮 1-3 止步';
        }
        return '瑞士轮 0-3 止步';
      }
      if (format === 'play_in_gsl') {
        const lastStage =
          record.stagesPlayed[record.stagesPlayed.length - 1]?.stage.toLowerCase() ?? '';
        if (
          lastStage.includes('playin') ||
          lastStage.includes('play_in') ||
          lastStage.includes('play-in')
        ) {
          return 'Play-In 阶段止步';
        }
        return 'GSL 小组赛止步';
      }
      if (format === 'double_elim') return '败者组止步';
      if (format === 'single_elim') return '单败淘汰止步';
      if (format === 'round_robin') return '循环赛止步';
      return 'GSL 小组赛止步';
    }
  }
}

const TEAM_MAP: ReadonlyMap<string, TeamConfig> = new Map(TEAMS.map((team) => [team.id, team]));

export function getTeamById(teamId: string): TeamConfig {
  const team = TEAM_MAP.get(teamId);
  if (!team) {
    throw new Error(`Unknown teamId: ${teamId}`);
  }
  return team;
}

export function getTeamSnapshotForYear(teamId: string, year: number): TeamSnapshot {
  const team = getTeamById(teamId);
  const exact = team.snapshots.find((snap) => snap.years[0] <= year && year <= snap.years[1]);
  if (exact) return exact;

  // Fallback to closest chronological snapshot if queried outside active window.
  let best = team.snapshots[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const snap of team.snapshots) {
    const dist = year < snap.years[0] ? snap.years[0] - year : year - snap.years[1];
    if (dist < bestDist) {
      bestDist = dist;
      best = snap;
    }
  }
  return best;
}

/**
 * Team effective power:
 * T_power = TeamBasePower * 0.60 + P_base * M_form * 0.30 + IGL_Comms_Bonus * 0.10 + bonusPower
 */
export function calculateTeamPower(
  teamBasePower: number,
  playerBasePower: number,
  formMultiplier: number,
  iglCommsBonus: number,
  bonusPower = 0,
): number {
  return (
    teamBasePower * 0.6 +
    playerBasePower * formMultiplier * 0.3 +
    iglCommsBonus * 0.1 +
    bonusPower
  );
}

/**
 * Normalizes an AI opponent's basePower onto the same T_power scale as the player's team
 * so an average starter does not artificially penalize their own roster by ~6 points.
 */
export function calculateOpponentEffectivePower(oppBasePower: number): number {
  const aiStarterBase = 43.8 + oppBasePower * 0.35;
  const aiComms = (oppBasePower * 0.6 + 68 * 0.4) * 1.03;
  return oppBasePower * 0.6 + aiStarterBase * 0.3 + aiComms * 0.1;
}

/**
 * Symmetric tournament-level historical form anchor for LOD-3 events.
 * Applied equally to the player's team and AI opponents so historical champions
 * keep their peak aura regardless of which side the player is on.
 */
function getHistoricalMomentumEdge(
  teamId: string,
  tournament: Pick<TournamentScheduleItem, 'realWinner' | 'realFinalists'> | undefined,
  winnerBonus: number,
  finalistBonus: number,
): number {
  if (!tournament) return 0;
  if (tournament.realWinner === teamId) return winnerBonus;
  if (tournament.realFinalists.includes(teamId)) return finalistBonus;
  return 0;
}

/**
 * Logistic single-map win probability strictly clamped to [0.06, 0.94].
 */
export function calculateMapWinProbability(powerA: number, powerB: number): number {
  const raw = 1 / (1 + Math.exp(-(powerA - powerB) / 12));
  return clamp(raw, WIN_PROB_MIN, WIN_PROB_MAX);
}

export function calculateSeriesWinProbability(
  mapWinProb: number,
  format: 'BO3' | 'BO5',
): number {
  const p = clamp(mapWinProb, WIN_PROB_MIN, WIN_PROB_MAX);
  if (format === 'BO5') {
    return clamp(p * p * p * (10 - 15 * p + 6 * p * p), 0.01, 0.99);
  }
  return clamp(p * p * (3 - 2 * p), 0.02, 0.98);
}

/**
 * Adjusts half win probability with tactical choice & optional IGL opponent-read bonus.
 */
export function resolveHalfWinProbability(
  baseWinProb: number,
  tacticalWinProbDelta: number,
  iglReadTriggered: boolean,
): number {
  const iglBonus = iglReadTriggered ? 0.05 : 0;
  return clamp(baseWinProb + tacticalWinProbDelta + iglBonus, WIN_PROB_MIN, WIN_PROB_MAX);
}

/**
 * Converts a single-map win probability in [0.06, 0.94] to the calibrated per-round
 * Bernoulli win probability so a full MR12/MR15 map preserves the target map win rate.
 */
export function mapWinProbToRoundWinProb(mapWinProb: number, halfRounds: number): number {
  const p = clamp(mapWinProb, WIN_PROB_MIN, WIN_PROB_MAX);
  const logit = Math.log(p / (1 - p));
  const scale = halfRounds <= 12 ? 4.45 : 4.95;
  return 1 / (1 + Math.exp(-logit / scale));
}

/**
 * Low-butterfly-effect outcome resolver:
 * Keeps historical finalists/champion anchored whenever the player's team didn't directly
 * displace them, while guaranteeing an eliminated team never wins and the champion is always
 * one of the two finalists.
 */
export function resolveConvergedOutcome(
  tournament: Pick<TournamentScheduleItem, 'participants' | 'realFinalists' | 'realWinner'>,
  teamId: string,
  placement: TournamentPlacement,
  opponentTeamId: string,
): { championId: string; finalists: [string, string]; finalOpponentId: string } {
  const [realF1, realF2] = tournament.realFinalists;
  const pickFallbackTeam = (excludeA: string, excludeB?: string): string =>
    tournament.participants.find((id) => id !== excludeA && id !== excludeB) ??
    (opponentTeamId !== excludeA && opponentTeamId !== excludeB ? opponentTeamId : excludeA);

  if (placement === '1st') {
    const finalOpp =
      teamId === realF1
        ? realF2
        : teamId === realF2
          ? realF1
          : opponentTeamId !== teamId
            ? opponentTeamId
            : pickFallbackTeam(teamId);
    return { championId: teamId, finalists: [teamId, finalOpp], finalOpponentId: finalOpp };
  }

  if (placement === '2nd') {
    const championId =
      tournament.realWinner !== teamId
        ? tournament.realWinner
        : teamId === realF1
          ? realF2
          : teamId === realF2
            ? realF1
            : opponentTeamId !== teamId
              ? opponentTeamId
              : pickFallbackTeam(teamId);
    return { championId, finalists: [teamId, championId], finalOpponentId: championId };
  }

  if (teamId !== realF1 && teamId !== realF2) {
    return {
      championId: tournament.realWinner,
      finalists: [realF1, realF2],
      finalOpponentId: opponentTeamId,
    };
  }

  const remainingFinalist = teamId === realF1 ? realF2 : realF1;
  const replacementFinalist =
    opponentTeamId !== teamId && opponentTeamId !== remainingFinalist
      ? opponentTeamId
      : pickFallbackTeam(teamId, remainingFinalist);
  const championId =
    tournament.realWinner === teamId ? remainingFinalist : tournament.realWinner;
  return {
    championId,
    finalists: [remainingFinalist, replacementFinalist],
    finalOpponentId: opponentTeamId,
  };
}

export interface VetoTeamInput {
  id: string;
  name: string;
  permaban: string;
  strongMaps: readonly string[];
}

function pickBanMap(
  remaining: readonly string[],
  acting: VetoTeamInput,
  opponent: VetoTeamInput,
  allowPermaban: boolean,
  rng: Rng,
): string {
  if (allowPermaban && remaining.includes(acting.permaban)) {
    return acting.permaban;
  }

  const actingStrong = new Set(acting.strongMaps);
  const oppStrong = new Set(opponent.strongMaps);
  const candidates = remaining.map((map) => {
    let weight = 10;
    if (oppStrong.has(map)) weight += 18;
    if (actingStrong.has(map)) weight = Math.max(1, weight - 8);
    return { item: map, weight };
  });
  return weightedPick(candidates, rng);
}

function pickPlayMap(
  remaining: readonly string[],
  acting: VetoTeamInput,
  opponent: VetoTeamInput,
  rng: Rng,
): string {
  const actingStrong = new Set(acting.strongMaps);
  const oppStrong = new Set(opponent.strongMaps);
  const candidates = remaining.map((map) => {
    let weight = 8;
    if (actingStrong.has(map)) weight += 28;
    if (oppStrong.has(map)) weight = Math.max(2, weight - 5);
    return { item: map, weight };
  });
  return weightedPick(candidates, rng);
}

/**
 * Generates standard 7-step HLTV map veto for BO3 (3 maps) or BO5 (5 maps).
 * Always bans each side's permaban first if present in the year's activeMapPool.
 */
export function generateMapVeto(
  format: 'BO3' | 'BO5',
  activeMapPool: readonly string[],
  teamA: VetoTeamInput,
  teamB: VetoTeamInput,
  rng: Rng,
): MapVetoResult {
  if (activeMapPool.length !== 7) {
    throw new Error(`Map veto requires exactly 7 active maps, got ${activeMapPool.length}`);
  }

  const remaining = [...activeMapPool];
  const steps: MapVetoStep[] = [];
  const maps: VetoedMap[] = [];

  const removeFromPool = (map: string) => {
    const idx = remaining.indexOf(map);
    if (idx === -1) throw new Error(`Map ${map} not found in remaining pool`);
    remaining.splice(idx, 1);
  };

  const applyAction = (
    stepNum: number,
    acting: VetoTeamInput,
    opponent: VetoTeamInput,
    action: 'ban' | 'pick',
    isFirstBan: boolean,
  ) => {
    const map =
      action === 'ban'
        ? pickBanMap(remaining, acting, opponent, isFirstBan, rng)
        : pickPlayMap(remaining, acting, opponent, rng);
    removeFromPool(map);

    const verb = action === 'ban' ? 'removed' : 'picked';
    steps.push({
      step: stepNum,
      teamId: acting.id,
      teamName: acting.name,
      action,
      map,
      text: `${stepNum}. ${acting.name} ${verb} ${map}`,
    });

    if (action === 'pick') {
      maps.push({ order: maps.length + 1, map, pickedBy: acting.id });
    }
  };

  applyAction(1, teamA, teamB, 'ban', true);
  applyAction(2, teamB, teamA, 'ban', true);
  applyAction(3, teamA, teamB, 'pick', false);
  applyAction(4, teamB, teamA, 'pick', false);

  if (format === 'BO5') {
    applyAction(5, teamA, teamB, 'pick', false);
    applyAction(6, teamB, teamA, 'pick', false);
  } else {
    applyAction(5, teamA, teamB, 'ban', false);
    applyAction(6, teamB, teamA, 'ban', false);
  }

  const decider = remaining[0]!;
  steps.push({
    step: 7,
    teamId: null,
    teamName: null,
    action: 'decider',
    map: decider,
    text: `7. ${decider} was left over`,
  });
  maps.push({ order: maps.length + 1, map: decider, pickedBy: null });

  return { format, steps, maps };
}

function aggregatePlayerMatchStats(
  items: readonly PlayerMatchStats[],
  roundsPerItem: readonly number[],
): PlayerMatchStats {
  if (items.length === 0) {
    throw new Error('Cannot aggregate empty PlayerMatchStats');
  }
  let kills = 0;
  let deaths = 0;
  let totalRounds = 0;
  let adrWeighted = 0;
  let kastWeighted = 0;
  let swingWeighted = 0;
  let mkWeighted = 0;
  let ratingWeighted = 0;

  let bestTierOrder = 0;
  const tierRank = { C: 1, B: 2, A: 3, S: 4 } as const;
  let representativeBranch = items[0]!.formBranch;
  let representativeTier = items[0]!.formTier;

  for (let i = 0; i < items.length; i += 1) {
    const stat = items[i]!;
    const rounds = Math.max(12, roundsPerItem[i] ?? 24);
    kills += stat.kills;
    deaths += stat.deaths;
    totalRounds += rounds;
    adrWeighted += stat.adr * rounds;
    kastWeighted += stat.kast * rounds;
    swingWeighted += stat.roundSwing * rounds;
    mkWeighted += stat.multiKills * rounds;
    ratingWeighted += stat.rating * rounds;

    if (stat.formBranch === 'life_game' && tierRank[stat.formTier] >= bestTierOrder) {
      bestTierOrder = tierRank[stat.formTier];
      representativeBranch = 'life_game';
      representativeTier = 'S';
    } else if (stat.formBranch === 'soft_foot' && bestTierOrder === 0) {
      representativeBranch = 'soft_foot';
      representativeTier = 'C';
    }
  }

  const avgRating = round2(clamp(ratingWeighted / totalRounds, RATING_MIN, RATING_MAX));
  if (representativeBranch === 'normal') {
    representativeTier = avgRating >= 1.12 ? 'A' : avgRating < 0.88 ? 'C' : 'B';
  }

  return {
    kills,
    deaths,
    kpr: round2(kills / totalRounds),
    surviving: round1(clamp((1 - deaths / totalRounds) * 100, 5, 85)),
    adr: round1(adrWeighted / totalRounds),
    multiKills: round1(mkWeighted / totalRounds),
    kast: round1(kastWeighted / totalRounds),
    roundSwing: round2(swingWeighted / totalRounds),
    rating: avgRating,
    formTier: representativeTier,
    formBranch: representativeBranch,
  };
}

export interface TournamentSimContext {
  player: PlayerProfile;
  teamId: string;
  era: EraYearConfig;
  tournament: TournamentScheduleItem;
  qualifiedViaQualifier: boolean;
}

function getFieldAveragePower(
  participants: readonly string[],
  excludeTeamId: string,
  year: number,
): number {
  const others = participants.filter((id) => id !== excludeTeamId);
  if (others.length === 0) return 75;
  let total = 0;
  for (const id of others) {
    total += getTeamSnapshotForYear(id, year).basePower;
  }
  return total / others.length;
}

function pickOpponentFromPool(
  pool: readonly string[],
  year: number,
  rng: Rng,
  preferStronger = false,
): string {
  const candidates = pool.map((id) => {
    const power = getTeamSnapshotForYear(id, year).basePower;
    const weight = preferStronger ? Math.max(5, power - 40) : 10;
    return { item: id, weight };
  });
  return weightedPick(candidates, rng);
}

function pickRandomActiveMap(era: EraYearConfig, rng: Rng): string {
  const idx = Math.floor(rng() * era.activeMapPool.length);
  return era.activeMapPool[clamp(idx, 0, era.activeMapPool.length - 1)]!;
}

/**
 * LOD-1 (T2 regional event): single weighted placement roll + 1-line summary metrics.
 */
export function simulateLOD1Tournament(ctx: TournamentSimContext, rng: Rng): TournamentRecord {
  const { player, teamId, era, tournament } = ctx;
  const team = getTeamById(teamId);
  const teamSnap = getTeamSnapshotForYear(teamId, era.year);
  const pBase = calculateBasePower(player);
  const form = sampleFormMultiplier(player, rng);
  const iglBonus = calculateIglCommsBonus(player, teamSnap.basePower);
  const teamPower = calculateTeamPower(teamSnap.basePower, pBase, form.multiplier, iglBonus);
  const fieldAvg = getFieldAveragePower(tournament.participants, teamId, era.year);
  const mapWinProb = calculateMapWinProbability(teamPower, calculateOpponentEffectivePower(fieldAvg));

  const placementWeights: Array<{ item: TournamentPlacement; weight: number }> = [
    { item: '1st', weight: Math.max(4, mapWinProb * mapWinProb * 45) },
    { item: '2nd', weight: Math.max(6, mapWinProb * 28) },
    { item: '3rd-4th', weight: Math.max(10, 24) },
    { item: '5th-8th', weight: Math.max(8, (1 - mapWinProb) * 32) },
    { item: 'GroupStage', weight: Math.max(5, (1 - mapWinProb) * (1 - mapWinProb) * 40) },
  ];
  const placement = weightedPick(placementWeights, rng);

  const otherParticipants = tournament.participants.filter((id) => id !== teamId);
  const opponentTeamId =
    otherParticipants.length > 0
      ? pickOpponentFromPool(otherParticipants, era.year, rng)
      : tournament.realWinner;

  const rating = calculatePlayerRating(player, form, {
    gameVersion: era.gameVersion,
    team,
  });
  const winBias = placement === '1st' ? 1 : placement === '2nd' ? 0.4 : -0.3;
  const stats = derivePlayerMatchStats(rating, form, 24, rng, winBias);
  const playedMap = pickRandomActiveMap(era, rng);

  const outcome = resolveConvergedOutcome(tournament, teamId, placement, opponentTeamId);
  const resolvedOppId = outcome.finalOpponentId;
  const wonMvp = placement === '1st' && stats.rating >= 1.15;
  const wonEvp = !wonMvp && (placement === '1st' || placement === '2nd') && stats.rating >= 1.1;

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    year: era.year,
    month: tournament.month,
    period: tournament.period,
    tier: tournament.tier,
    format: resolveTournamentFormat(tournament, era.year),
    lodLevel: 1,
    finalFormat: tournament.finalFormat,
    teamId,
    qualifiedViaQualifier: ctx.qualifiedViaQualifier,
    placement,
    championId: outcome.championId,
    finalists: outcome.finalists,
    opponentTeamId: resolvedOppId,
    stagesPlayed: [
      {
        stage: tournament.stages[0] ?? 'MainEvent',
        opponentTeamId: resolvedOppId,
        won: placement === '1st',
        scoreFor: placement === '1st' ? 2 : 1,
        scoreAgainst: placement === '1st' ? 0 : 2,
        playerStats: stats,
      },
    ],
    playerStats: stats,
    wonMvp,
    wonEvp,
    mapRatings: [{ map: playedMap, rating: stats.rating }],
  };
}

/**
 * LOD-2 (regular T1 event): two-phase simulation (GroupStage/Swiss -> Playoffs).
 */
export function simulateLOD2Tournament(ctx: TournamentSimContext, rng: Rng): TournamentRecord {
  const { player, teamId, era, tournament } = ctx;
  const team = getTeamById(teamId);
  const teamSnap = getTeamSnapshotForYear(teamId, era.year);
  const pBase = calculateBasePower(player);
  const iglBonus = calculateIglCommsBonus(player, teamSnap.basePower);
  const others = tournament.participants.filter((id) => id !== teamId);
  const groupOppId =
    others.length > 0 ? pickOpponentFromPool(others, era.year, rng) : tournament.realWinner;
  const groupOppPower = calculateOpponentEffectivePower(
    getTeamSnapshotForYear(groupOppId, era.year).basePower,
  );

  const groupForm = sampleFormMultiplier(player, rng);
  const groupTeamPower = calculateTeamPower(teamSnap.basePower, pBase, groupForm.multiplier, iglBonus);
  const advanceProb = calculateSeriesWinProbability(
    calculateMapWinProbability(groupTeamPower, groupOppPower),
    'BO3',
  );
  const passedGroups = rng() < advanceProb;

  const groupRating = calculatePlayerRating(player, groupForm, {
    gameVersion: era.gameVersion,
    team,
  });
  const groupStats = derivePlayerMatchStats(groupRating, groupForm, 48, rng, passedGroups ? 0.6 : -0.7);
  const groupMap = pickRandomActiveMap(era, rng);

  const stagesPlayed: StagePlayResult[] = [
    {
      stage: tournament.stages[0] ?? 'GroupStage',
      opponentTeamId: groupOppId,
      won: passedGroups,
      scoreFor: passedGroups ? 2 : rng() < 0.45 ? 1 : 0,
      scoreAgainst: passedGroups ? (rng() < 0.45 ? 1 : 0) : 2,
      playerStats: groupStats,
    },
  ];
  const mapRatings: Array<{ map: string; rating: number }> = [{ map: groupMap, rating: groupStats.rating }];

  if (!passedGroups) {
    const groupOutcome = resolveConvergedOutcome(tournament, teamId, 'GroupStage', groupOppId);
    return {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      year: era.year,
      month: tournament.month,
      period: tournament.period,
      tier: tournament.tier,
      format: resolveTournamentFormat(tournament, era.year),
      lodLevel: 2,
      finalFormat: tournament.finalFormat,
      teamId,
      qualifiedViaQualifier: ctx.qualifiedViaQualifier,
      placement: 'GroupStage',
      championId: groupOutcome.championId,
      finalists: groupOutcome.finalists,
      opponentTeamId: groupOppId,
      stagesPlayed,
      playerStats: groupStats,
      wonMvp: false,
      wonEvp: false,
      mapRatings,
    };
  }

  // Phase 2: Playoffs weighted outcome roll
  const playoffForm = sampleFormMultiplier(player, rng);
  const playoffPool = others.filter((id) => id !== groupOppId);
  const playoffOppId =
    playoffPool.length > 0
      ? pickOpponentFromPool(playoffPool, era.year, rng, true)
      : groupOppId;
  const playoffOppPower = calculateOpponentEffectivePower(
    getTeamSnapshotForYear(playoffOppId, era.year).basePower,
  );
  const playoffTeamPower = calculateTeamPower(
    teamSnap.basePower,
    pBase,
    playoffForm.multiplier,
    iglBonus,
  );
  const playoffMapWinProb = calculateMapWinProbability(playoffTeamPower, playoffOppPower);

  const playoffPlacement = weightedPick<TournamentPlacement>(
    [
      { item: '1st', weight: Math.max(5, playoffMapWinProb * playoffMapWinProb * 50) },
      { item: '2nd', weight: Math.max(8, playoffMapWinProb * 32) },
      { item: '3rd-4th', weight: Math.max(12, 28) },
      { item: '5th-8th', weight: Math.max(10, (1 - playoffMapWinProb) * 42) },
    ],
    rng,
  );

  const rawPlayoffRating = calculatePlayerRating(player, playoffForm, {
    gameVersion: era.gameVersion,
    team,
    isMajorPlayoff: true,
  });
  const playoffRating = round2(
    clamp(
      rawPlayoffRating +
        (playoffPlacement === '1st'
          ? 0.03
          : playoffForm.branch === 'soft_foot'
            ? -0.08
            : -0.055),
      RATING_MIN,
      RATING_MAX,
    ),
  );
  const playoffStats = derivePlayerMatchStats(
    playoffRating,
    playoffForm,
    56,
    rng,
    playoffPlacement === '1st' ? 1 : playoffPlacement === '2nd' ? 0.3 : -0.4,
  );
  const playoffMap = pickRandomActiveMap(era, rng);

  const outcome = resolveConvergedOutcome(tournament, teamId, playoffPlacement, playoffOppId);
  const resolvedPlayoffOppId = outcome.finalOpponentId;

  stagesPlayed.push({
    stage: tournament.stages[1] ?? 'Playoffs',
    opponentTeamId: resolvedPlayoffOppId,
    won: playoffPlacement === '1st',
    scoreFor: playoffPlacement === '1st' ? 2 : playoffPlacement === '2nd' ? 1 : 0,
    scoreAgainst: playoffPlacement === '1st' ? 1 : 2,
    playerStats: playoffStats,
  });
  mapRatings.push({ map: playoffMap, rating: playoffStats.rating });

  const combinedStats = aggregatePlayerMatchStats([groupStats, playoffStats], [48, 56]);
  const wonMvp = playoffPlacement === '1st' && combinedStats.rating >= 1.15;
  const wonEvp =
    !wonMvp &&
    (playoffPlacement === '1st' || playoffPlacement === '2nd' || playoffPlacement === '3rd-4th') &&
    combinedStats.rating >= 1.12;

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    year: era.year,
    month: tournament.month,
    period: tournament.period,
    tier: tournament.tier,
    format: resolveTournamentFormat(tournament, era.year),
    lodLevel: 2,
    finalFormat: tournament.finalFormat,
    teamId,
    qualifiedViaQualifier: ctx.qualifiedViaQualifier,
    placement: playoffPlacement,
    championId: outcome.championId,
    finalists: outcome.finalists,
    opponentTeamId: resolvedPlayoffOppId,
    stagesPlayed,
    playerStats: combinedStats,
    wonMvp,
    wonEvp,
    mapRatings,
  };
}

export type LOD3PrelimOutcome =
  | {
      reachedFinal: false;
      record: TournamentRecord;
    }
  | {
      reachedFinal: true;
      finalOpponentId: string;
      stagesPlayed: StagePlayResult[];
      prelimStats: PlayerMatchStats;
      mapRatings: Array<{ map: string; rating: number }>;
    };

function mapStageToEliminationPlacement(stage: string, stageIdx: number, totalPreFinalStages: number): TournamentPlacement {
  const lower = stage.toLowerCase();
  if (lower.includes('semi')) return '3rd-4th';
  if (lower.includes('quarter')) return '5th-8th';
  if (stageIdx === totalPreFinalStages - 1) return '3rd-4th';
  if (stageIdx === totalPreFinalStages - 2) return '5th-8th';
  return 'GroupStage';
}

/**
 * LOD-3 (Major / Katowice / Cologne):
 * Steps through every pre-Final stage with low-butterfly-effect bracket anchoring.
 * Eliminated early -> realWinner anchored. Beats a realFinalist in Semifinal -> meets the other realFinalist in Final.
 */
export function simulateLOD3Prelims(ctx: TournamentSimContext, rng: Rng): LOD3PrelimOutcome {
  const { player, teamId, era, tournament } = ctx;
  const team = getTeamById(teamId);
  const teamSnap = getTeamSnapshotForYear(teamId, era.year);
  const pBase = calculateBasePower(player);
  const iglBonus = calculateIglCommsBonus(player, teamSnap.basePower);

  const preFinalStages = tournament.stages.filter((s) => s !== 'Final');
  const [realF1, realF2] = tournament.realFinalists;
  const playerIsF1 = teamId === realF1;
  const playerIsF2 = teamId === realF2;

  // Low-butterfly-effect semifinal/final anchoring:
  // If player isn't a real finalist, they must beat one realFinalist in the Semifinal to face the other in the Final.
  let semifinalFinalistTarget: string | null = null;
  let reservedFinalOpponent: string;
  if (playerIsF1) {
    reservedFinalOpponent = realF2;
  } else if (playerIsF2) {
    reservedFinalOpponent = realF1;
  } else {
    semifinalFinalistTarget = weightedPick(
      [
        { item: realF1, weight: 50 },
        { item: realF2, weight: 50 },
      ],
      rng,
    );
    reservedFinalOpponent = semifinalFinalistTarget === realF1 ? realF2 : realF1;
  }

  const allOthers = tournament.participants.filter((id) => id !== teamId);
  const stagesPlayed: StagePlayResult[] = [];
  const statsList: PlayerMatchStats[] = [];
  const roundsList: number[] = [];
  const mapRatings: Array<{ map: string; rating: number }> = [];
  const facedOpponents = new Set<string>();

  for (let i = 0; i < preFinalStages.length; i += 1) {
    const stage = preFinalStages[i]!;
    const isSemifinal = stage === 'Semifinal' || i === preFinalStages.length - 1;
    const isPlayoffStage = stage === 'Quarterfinal' || isSemifinal;

    let opponentTeamId: string;
    if (isSemifinal && semifinalFinalistTarget) {
      opponentTeamId = semifinalFinalistTarget;
    } else {
      const preferredPool = allOthers.filter(
        (id) =>
          id !== reservedFinalOpponent &&
          id !== semifinalFinalistTarget &&
          !facedOpponents.has(id),
      );
      const fallbackPool = allOthers.filter((id) => id !== reservedFinalOpponent);
      const pool =
        preferredPool.length > 0
          ? preferredPool
          : fallbackPool.length > 0
            ? fallbackPool
            : allOthers;
      opponentTeamId = pickOpponentFromPool(pool, era.year, rng, isPlayoffStage);
    }

    facedOpponents.add(opponentTeamId);
    const oppPower =
      calculateOpponentEffectivePower(getTeamSnapshotForYear(opponentTeamId, era.year).basePower) +
      getHistoricalMomentumEdge(opponentTeamId, tournament, 2.8, 1.3);
    const form = sampleFormMultiplier(player, rng);
    const stageBonus =
      (isPlayoffStage ? sumTalentHook(player.talentIds, 'majorPlayoffMultiplier') * 20 : 0) +
      getHistoricalMomentumEdge(teamId, tournament, 2.8, 1.3);
    const teamPower = calculateTeamPower(
      teamSnap.basePower,
      pBase,
      form.multiplier,
      iglBonus,
      stageBonus,
    );
    const winProb = calculateSeriesWinProbability(
      calculateMapWinProbability(teamPower, oppPower),
      'BO3',
    );
    const won = rng() < winProb;

    const rawStageRating = calculatePlayerRating(player, form, {
      gameVersion: era.gameVersion,
      team,
      isMajorPlayoff: isPlayoffStage,
    });
    const rating =
      isPlayoffStage && !won
        ? round2(
            clamp(
              rawStageRating - (form.branch === 'soft_foot' ? 0.08 : 0.02),
              RATING_MIN,
              RATING_MAX,
            ),
          )
        : rawStageRating;
    const seriesMaps = rng() < 0.45 ? 3 : 2;
    const rounds = seriesMaps * (era.gameVersion === 'CS2' ? 21 : 26);
    const stats = derivePlayerMatchStats(rating, form, rounds, rng, won ? 0.65 : -0.65);

    stagesPlayed.push({
      stage,
      opponentTeamId,
      won,
      scoreFor: won ? 2 : seriesMaps === 3 ? 1 : 0,
      scoreAgainst: won ? (seriesMaps === 3 ? 1 : 0) : 2,
      playerStats: stats,
    });
    statsList.push(stats);
    roundsList.push(rounds);
    mapRatings.push({ map: pickRandomActiveMap(era, rng), rating: stats.rating });

    if (!won) {
      const placement = mapStageToEliminationPlacement(stage, i, preFinalStages.length);
      const combinedStats = aggregatePlayerMatchStats(statsList, roundsList);
      const outcome = resolveConvergedOutcome(tournament, teamId, placement, opponentTeamId);
      return {
        reachedFinal: false,
        record: {
          tournamentId: tournament.id,
          tournamentName: tournament.name,
          year: era.year,
          month: tournament.month,
          period: tournament.period,
          tier: tournament.tier,
          format: resolveTournamentFormat(tournament, era.year),
          lodLevel: 3,
          finalFormat: tournament.finalFormat,
          teamId,
          qualifiedViaQualifier: ctx.qualifiedViaQualifier,
          placement,
          championId: outcome.championId,
          finalists: outcome.finalists,
          opponentTeamId,
          stagesPlayed,
          playerStats: combinedStats,
          wonMvp: false,
          wonEvp: (placement === '3rd-4th' || placement === '5th-8th') && combinedStats.rating >= 1.15,
          mapRatings,
        },
      };
    }
  }

  return {
    reachedFinal: true,
    finalOpponentId: reservedFinalOpponent,
    stagesPlayed,
    prelimStats: aggregatePlayerMatchStats(statsList, roundsList),
    mapRatings,
  };
}

// ---------------------------------------------------------------------------
// Final Match Micro-Simulation Engine (BO3 / BO5)
// ---------------------------------------------------------------------------

function buildRosterForTeam(
  team: TeamConfig,
  snap: TeamSnapshot,
  player?: PlayerProfile,
): Array<{ playerId: string; name: string; countryCode: string; isPlayer: boolean }> {
  if (!player) {
    return snap.coreRoster.slice(0, 5).map((memberName, idx) => ({
      playerId: `${team.id}_${idx}_${memberName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      name: memberName,
      countryCode: team.countryCode,
      isPlayer: false,
    }));
  }

  const teammates = snap.coreRoster
    .filter((name) => name.toLowerCase() !== player.id.toLowerCase())
    .slice(0, 4);

  return [
    {
      playerId: player.id,
      name: player.id,
      countryCode: player.countryCode,
      isPlayer: true,
    },
    ...teammates.map((memberName, idx) => ({
      playerId: `${team.id}_tm_${idx}_${memberName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      name: memberName,
      countryCode: team.countryCode,
      isPlayer: false,
    })),
  ];
}

function sampleAiForm(rng: Rng): FormSample {
  const roll = rng();
  if (roll < 0.045) {
    return { multiplier: 0.58 + rng() * 0.2, branch: 'soft_foot', tier: 'C' };
  }
  if (roll < 0.085) {
    return { multiplier: 1.25 + rng() * 0.22, branch: 'life_game', tier: 'S' };
  }
  const multiplier = clamp(1 + sampleStandardNormal(rng) * 0.09, 0.82, 1.18);
  return {
    multiplier,
    branch: 'normal',
    tier: multiplier >= 1.05 ? 'A' : 'B',
  };
}

export interface CreateFinalSessionParams {
  player: PlayerProfile;
  teamId: string;
  opponentTeamId: string;
  era: EraYearConfig;
  tournament: TournamentScheduleItem;
}

export function createFinalMatchSession(
  params: CreateFinalSessionParams,
  rng: Rng,
): FinalMatchSession {
  const { player, teamId, opponentTeamId, era, tournament } = params;
  const teamA = getTeamById(teamId);
  const teamB = getTeamById(opponentTeamId);
  const snapA = getTeamSnapshotForYear(teamId, era.year);
  const snapB = getTeamSnapshotForYear(opponentTeamId, era.year);

  const veto = generateMapVeto(
    tournament.finalFormat,
    era.activeMapPool,
    { id: teamA.id, name: teamA.name, permaban: snapA.permaban, strongMaps: snapA.strongMaps },
    { id: teamB.id, name: teamB.name, permaban: snapB.permaban, strongMaps: snapB.strongMaps },
    rng,
  );

  const rosterA = buildRosterForTeam(teamA, snapA, player);
  const rosterB = buildRosterForTeam(teamB, snapB);

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    year: era.year,
    gameVersion: era.gameVersion,
    format: tournament.finalFormat,
    mapsToWin: tournament.finalFormat === 'BO5' ? 3 : 2,
    teamAId: teamA.id,
    teamAName: teamA.name,
    teamBId: teamB.id,
    teamBName: teamB.name,
    rosterA,
    rosterB,
    veto,
    seriesScoreA: 0,
    seriesScoreB: 0,
    currentMapIndex: 0,
    currentMap: null,
    completedMaps: [],
    allMapsStats: [],
    pendingTacticalDecision: null,
    status: 'in_progress',
    winnerTeamId: null,
    mvpPlayerId: null,
  };
}

export interface FinalStepContext {
  player: PlayerProfile;
  modeConfig: ModeConfig;
}

function getRegulationConfig(gameVersion: GameVersion): { halfRounds: number; winTarget: number } {
  const halfRounds = gameVersion === 'CS2' ? 12 : 15;
  return { halfRounds, winTarget: halfRounds + 1 };
}

function computeMapBaseWinProb(
  session: FinalMatchSession,
  mapName: string,
  player: PlayerProfile,
  playerForm: FormSample,
  teammateForms: readonly FormSample[],
  opponentForms: readonly FormSample[],
): number {
  const snapA = getTeamSnapshotForYear(session.teamAId, session.year);
  const snapB = getTeamSnapshotForYear(session.teamBId, session.year);

  const avgTeammateMult =
    teammateForms.reduce((acc, f) => acc + f.multiplier, 0) / Math.max(1, teammateForms.length);
  const avgOppMult =
    opponentForms.reduce((acc, f) => acc + f.multiplier, 0) / Math.max(1, opponentForms.length);

  const pBase = calculateBasePower(player);
  const iglBonus = calculateIglCommsBonus(player, snapA.basePower);
  const strongMapEdgeA = snapA.strongMaps.includes(mapName)
    ? 2.2 + sumTalentHook(player.talentIds, 'strongMapBonus') * 40
    : 0;
  const strongMapEdgeB = snapB.strongMaps.includes(mapName) ? 2.2 : 0;
  const stageBonus = sumTalentHook(player.talentIds, 'majorPlayoffMultiplier') * 25;

  const era = getEraByYear(session.year);
  const tournament = era?.schedule.find((t) => t.id === session.tournamentId);
  const historicalFinalEdgeA = getHistoricalMomentumEdge(session.teamAId, tournament, 2.2, 1.0);
  const historicalFinalEdgeB = getHistoricalMomentumEdge(session.teamBId, tournament, 2.2, 1.0);

  const powerA = calculateTeamPower(
    snapA.basePower * (0.85 + 0.15 * avgTeammateMult),
    pBase,
    playerForm.multiplier,
    iglBonus,
    strongMapEdgeA + stageBonus + historicalFinalEdgeA,
  );
  const powerB =
    calculateOpponentEffectivePower(snapB.basePower * (0.85 + 0.15 * avgOppMult)) +
    strongMapEdgeB +
    historicalFinalEdgeB;

  return calculateMapWinProbability(powerA, powerB);
}

function simulateRoundsBatch(
  count: number,
  roundWinProb: number,
  pistolBonus: number,
  rng: Rng,
): { a: number; b: number } {
  let a = 0;
  let b = 0;
  for (let r = 0; r < count; r += 1) {
    const prob = r === 0 ? clamp(roundWinProb + pistolBonus, WIN_PROB_MIN, WIN_PROB_MAX) : roundWinProb;
    if (rng() < prob) a += 1;
    else b += 1;
  }
  return { a, b };
}

function buildTacticalDecision(
  session: FinalMatchSession,
  currentMap: FinalMapInProgress,
  phase: 'half2' | 'overtime',
  player: PlayerProfile,
  rng: Rng,
): PendingFinalTacticalDecision {
  const readProb = player.isIGL
    ? clamp(
        IGL_MODIFIER.finalReadBonusProb + sumTalentHook(player.talentIds, 'finalReadProbDelta'),
        0,
        0.85,
      )
    : 0;
  const iglReadTriggered = player.isIGL && rng() < readProb;

  const options: FinalTacticalOption[] = [
    {
      id: 'aggressive_execute',
      label: iglReadTriggered ? 'IGL 读懂对手：提速强攻薄弱包点' : '提速强攻与前压抢点',
      winProbDelta: 0.07,
      autoWeight: 50,
    },
    {
      id: 'default_discipline',
      label: iglReadTriggered ? 'IGL 读懂对手：针对性默认反制' : '稳健默认控图与残局纪律',
      winProbDelta: 0.05,
      autoWeight: 50,
    },
  ];

  return {
    mapIndex: session.currentMapIndex,
    map: currentMap.map,
    phase,
    scoreA: currentMap.scoreA,
    scoreB: currentMap.scoreB,
    iglReadTriggered,
    options,
  };
}

function promptOrApplyTacticalDecision(
  session: FinalMatchSession,
  mapState: FinalMapInProgress,
  phase: 'half2' | 'overtime',
  player: PlayerProfile,
  modeConfig: ModeConfig,
  rng: Rng,
): FinalMatchSession {
  const decision = buildTacticalDecision(session, mapState, phase, player, rng);
  if (modeConfig.pauseOnFinalTactics) {
    return {
      ...session,
      currentMap: mapState,
      pendingTacticalDecision: decision,
    };
  }
  const autoOption = weightedPick(
    decision.options.map((o) => ({ item: o, weight: o.autoWeight })),
    rng,
  );
  return {
    ...session,
    currentMap: {
      ...mapState,
      tacticalChoiceUsed: true,
      tacticalWinProbDelta: autoOption.winProbDelta,
      iglReadTriggered: decision.iglReadTriggered,
    },
    pendingTacticalDecision: null,
  };
}

function buildTenPlayerMapStats(
  session: FinalMatchSession,
  currentMap: FinalMapInProgress,
  winnerTeamId: string,
  rng: Rng,
): ScoreboardPlayerLine[] {
  const totalRounds = currentMap.scoreA + currentMap.scoreB;
  const teamAWon = winnerTeamId === session.teamAId;
  const snapA = getTeamSnapshotForYear(session.teamAId, session.year);
  const snapB = getTeamSnapshotForYear(session.teamBId, session.year);

  const lines: ScoreboardPlayerLine[] = [];

  for (let i = 0; i < session.rosterA.length; i += 1) {
    const member = session.rosterA[i]!;
    if (member.isPlayer) {
      const adjustedRating = round2(
        clamp(currentMap.playerRatingBase + (teamAWon ? 0.04 : -0.04), RATING_MIN, RATING_MAX),
      );
      const stats = derivePlayerMatchStats(
        adjustedRating,
        currentMap.playerForm,
        totalRounds,
        rng,
        teamAWon ? 0.8 : -0.8,
      );
      lines.push({
        ...stats,
        playerId: member.playerId,
        name: member.name,
        countryCode: member.countryCode,
        teamId: session.teamAId,
        isPlayer: true,
      });
    } else {
      const form = currentMap.teammateForms[i - 1] ?? sampleAiForm(rng);
      const aiBase = 0.65 + (snapA.basePower / 100) * 0.56;
      const aiRating = round2(
        clamp(aiBase * form.multiplier + (teamAWon ? 0.05 : -0.05), RATING_MIN, RATING_MAX),
      );
      const stats = derivePlayerMatchStats(
        aiRating,
        form,
        totalRounds,
        rng,
        teamAWon ? 0.6 : -0.6,
      );
      lines.push({
        ...stats,
        playerId: member.playerId,
        name: member.name,
        countryCode: member.countryCode,
        teamId: session.teamAId,
        isPlayer: false,
      });
    }
  }

  for (let i = 0; i < session.rosterB.length; i += 1) {
    const member = session.rosterB[i]!;
    const form = currentMap.opponentForms[i] ?? sampleAiForm(rng);
    const aiBase = 0.65 + (snapB.basePower / 100) * 0.56;
    const aiRating = round2(
      clamp(aiBase * form.multiplier + (!teamAWon ? 0.05 : -0.05), RATING_MIN, RATING_MAX),
    );
    const stats = derivePlayerMatchStats(
      aiRating,
      form,
      totalRounds,
      rng,
      !teamAWon ? 0.6 : -0.6,
    );
    lines.push({
      ...stats,
      playerId: member.playerId,
      name: member.name,
      countryCode: member.countryCode,
      teamId: session.teamBId,
      isPlayer: false,
    });
  }

  return lines;
}

function aggregateAllMapsScoreboard(maps: readonly FinalMapResult[]): ScoreboardPlayerLine[] {
  if (maps.length === 0) return [];
  const firstMap = maps[0]!;
  const roundsList = maps.map((m) => m.scoreA + m.scoreB);

  return firstMap.playerStats.map((template) => {
    const perMapStats = maps.map(
      (m) => m.playerStats.find((line) => line.playerId === template.playerId)!,
    );
    const agg = aggregatePlayerMatchStats(perMapStats, roundsList);
    return {
      ...agg,
      playerId: template.playerId,
      name: template.name,
      countryCode: template.countryCode,
      teamId: template.teamId,
      isPlayer: template.isPlayer,
    };
  });
}

function finalizeCurrentMap(
  session: FinalMatchSession,
  currentMap: FinalMapInProgress,
  rng: Rng,
): FinalMatchSession {
  const { halfRounds } = getRegulationConfig(session.gameVersion);
  const winnerTeamId = currentMap.scoreA > currentMap.scoreB ? session.teamAId : session.teamBId;
  const half2A =
    currentMap.overtimeCount > 0 ? halfRounds - currentMap.half1A : currentMap.scoreA - currentMap.half1A;
  const half2B =
    currentMap.overtimeCount > 0 ? halfRounds - currentMap.half1B : currentMap.scoreB - currentMap.half1B;
  const overtimeA = currentMap.overtimeCount > 0 ? currentMap.scoreA - halfRounds : 0;
  const overtimeB = currentMap.overtimeCount > 0 ? currentMap.scoreB - halfRounds : 0;

  const playerStats = buildTenPlayerMapStats(session, currentMap, winnerTeamId, rng);
  const mapResult: FinalMapResult = {
    order: currentMap.order,
    map: currentMap.map,
    pickedBy: currentMap.pickedBy,
    scoreA: currentMap.scoreA,
    scoreB: currentMap.scoreB,
    half1A: currentMap.half1A,
    half1B: currentMap.half1B,
    half2A,
    half2B,
    overtimeA,
    overtimeB,
    winnerTeamId,
    playerStats,
    playByPlay: currentMap.playByPlay,
  };

  const completedMaps = [...session.completedMaps, mapResult];
  const seriesScoreA = session.seriesScoreA + (winnerTeamId === session.teamAId ? 1 : 0);
  const seriesScoreB = session.seriesScoreB + (winnerTeamId === session.teamBId ? 1 : 0);
  const allMapsStats = aggregateAllMapsScoreboard(completedMaps);

  const seriesDone = seriesScoreA >= session.mapsToWin || seriesScoreB >= session.mapsToWin;
  let seriesWinner: string | null = null;
  let mvpPlayerId: string | null = null;

  if (seriesDone) {
    seriesWinner = seriesScoreA >= session.mapsToWin ? session.teamAId : session.teamBId;
    const winnerPlayers = allMapsStats
      .filter((line) => line.teamId === seriesWinner)
      .sort((a, b) => b.rating - a.rating);
    mvpPlayerId = winnerPlayers[0]?.playerId ?? null;
  }

  return {
    ...session,
    seriesScoreA,
    seriesScoreB,
    currentMapIndex: seriesDone ? session.currentMapIndex : session.currentMapIndex + 1,
    currentMap: null,
    completedMaps,
    allMapsStats,
    pendingTacticalDecision: null,
    status: seriesDone ? 'completed' : 'in_progress',
    winnerTeamId: seriesWinner,
    mvpPlayerId,
  };
}

/**
 * Advances a FinalMatchSession by one phase (half1 -> optional tactical pause -> half2 -> optional OT -> map finish).
 */
export function stepFinalMatch(
  session: FinalMatchSession,
  context: FinalStepContext,
  rng: Rng,
  tacticalChoiceId?: FinalTacticalOption['id'],
): FinalMatchSession {
  if (session.status === 'completed') return session;

  const { player, modeConfig } = context;
  const { halfRounds, winTarget } = getRegulationConfig(session.gameVersion);
  const teamA = getTeamById(session.teamAId);

  let currentMap = session.currentMap;
  let pendingDecision = session.pendingTacticalDecision;

  // Resolve pending tactical decision first if paused
  if (pendingDecision && currentMap) {
    let chosen: FinalTacticalOption | undefined;
    if (tacticalChoiceId) {
      chosen = pendingDecision.options.find((o) => o.id === tacticalChoiceId);
    } else if (!modeConfig.pauseOnFinalTactics) {
      chosen = weightedPick(
        pendingDecision.options.map((o) => ({ item: o, weight: o.autoWeight })),
        rng,
      );
    } else {
      return session;
    }

    if (!chosen) {
      throw new Error(`Invalid tactical choice: ${String(tacticalChoiceId)}`);
    }

    const tacticalEntry: FinalPlayByPlayEntry = {
      mapIndex: session.currentMapIndex,
      map: currentMap.map,
      phase: 'tactics',
      scoreA: currentMap.scoreA,
      scoreB: currentMap.scoreB,
      highlightPlayer: player.id,
      teamId: session.teamAId,
      summary: `${session.teamAName} 执行战术调整：${chosen.label}`,
    };

    currentMap = {
      ...currentMap,
      tacticalChoiceUsed: true,
      tacticalWinProbDelta: chosen.winProbDelta,
      iglReadTriggered: pendingDecision.iglReadTriggered,
      playByPlay: [...currentMap.playByPlay, tacticalEntry],
    };
    pendingDecision = null;
  }

  // Initialize next map if none active
  if (!currentMap) {
    const nextVetoMap = session.veto.maps[session.currentMapIndex];
    if (!nextVetoMap) {
      throw new Error(`Missing veto map at index ${session.currentMapIndex}`);
    }

    const playerForm = sampleFormMultiplier(player, rng, { isFinal: true });
    const playerRatingBase = calculatePlayerRating(player, playerForm, {
      gameVersion: session.gameVersion,
      team: teamA,
      isFinal: true,
      isMajorPlayoff: true,
    });
    const teammateForms = Array.from({ length: 4 }, () => sampleAiForm(rng));
    const opponentForms = Array.from({ length: 5 }, () => sampleAiForm(rng));

    currentMap = {
      order: nextVetoMap.order,
      map: nextVetoMap.map,
      pickedBy: nextVetoMap.pickedBy,
      phase: 'half1',
      half1A: 0,
      half1B: 0,
      scoreA: 0,
      scoreB: 0,
      overtimeCount: 0,
      playerForm,
      playerRatingBase,
      teammateForms,
      opponentForms,
      tacticalChoiceUsed: false,
      tacticalWinProbDelta: 0,
      iglReadTriggered: false,
      playByPlay: [],
    };
  }

  const baseMapWinProb = computeMapBaseWinProb(
    session,
    currentMap.map,
    player,
    currentMap.playerForm,
    currentMap.teammateForms,
    currentMap.opponentForms,
  );
  const pistolBonus = sumTalentHook(player.talentIds, 'pistolRoundBonus');

  if (currentMap.phase === 'half1') {
    const h1RoundWinProb = mapWinProbToRoundWinProb(baseMapWinProb, halfRounds);
    const h1 = simulateRoundsBatch(halfRounds, h1RoundWinProb, pistolBonus, rng);
    const leaderTeam = h1.a >= h1.b ? session.teamAId : session.teamBId;
    const leaderName = h1.a >= h1.b ? session.teamAName : session.teamBName;
    const highlight =
      h1.a >= h1.b
        ? player.id
        : (session.rosterB[Math.floor(rng() * session.rosterB.length)]?.name ?? session.teamBName);

    const h1Entry: FinalPlayByPlayEntry = {
      mapIndex: session.currentMapIndex,
      map: currentMap.map,
      phase: 'half1',
      scoreA: h1.a,
      scoreB: h1.b,
      highlightPlayer: highlight,
      teamId: leaderTeam,
      summary: `${currentMap.map} 上半场结束 (${h1.a}:${h1.b})，${leaderName} 凭借 ${highlight} 的关键发挥占据主动`,
    };

    const nextMapState: FinalMapInProgress = {
      ...currentMap,
      phase: 'half2',
      half1A: h1.a,
      half1B: h1.b,
      scoreA: h1.a,
      scoreB: h1.b,
      playByPlay: [...currentMap.playByPlay, h1Entry],
    };

    const isMatchPointOrDecider =
      session.seriesScoreA === session.mapsToWin - 1 ||
      session.seriesScoreB === session.mapsToWin - 1 ||
      session.currentMapIndex === session.veto.maps.length - 1;
    const isCloseHalf = Math.abs(h1.a - h1.b) <= 4;

    if (!nextMapState.tacticalChoiceUsed && (isMatchPointOrDecider || isCloseHalf)) {
      return promptOrApplyTacticalDecision(session, nextMapState, 'half2', player, modeConfig, rng);
    }

    return {
      ...session,
      currentMap: nextMapState,
      pendingTacticalDecision: null,
    };
  }

  if (currentMap.phase === 'half2') {
    const h2WinProb = resolveHalfWinProbability(
      baseMapWinProb,
      currentMap.tacticalWinProbDelta,
      currentMap.iglReadTriggered,
    );
    const h2RoundWinProb = mapWinProbToRoundWinProb(h2WinProb, halfRounds);

    let scoreA = currentMap.scoreA;
    let scoreB = currentMap.scoreB;
    let roundIdx = 0;
    while (scoreA < winTarget && scoreB < winTarget && !(scoreA === halfRounds && scoreB === halfRounds)) {
      const prob = roundIdx === 0 ? clamp(h2RoundWinProb + pistolBonus, WIN_PROB_MIN, WIN_PROB_MAX) : h2RoundWinProb;
      if (rng() < prob) scoreA += 1;
      else scoreB += 1;
      roundIdx += 1;
    }

    const wentToOT = scoreA === halfRounds && scoreB === halfRounds;
    const h2Entry: FinalPlayByPlayEntry = {
      mapIndex: session.currentMapIndex,
      map: currentMap.map,
      phase: 'half2',
      scoreA,
      scoreB,
      highlightPlayer: scoreA >= scoreB ? player.id : (session.rosterB[0]?.name ?? session.teamBName),
      teamId: scoreA >= scoreB ? session.teamAId : session.teamBId,
      summary: wentToOT
        ? `${currentMap.map} 常规时间战平 (${scoreA}:${scoreB})，双方进入加时决战`
        : `${currentMap.map} 下半场终结 (${scoreA}:${scoreB})，${scoreA > scoreB ? session.teamAName : session.teamBName} 拿下本图`,
    };

    const updatedMap: FinalMapInProgress = {
      ...currentMap,
      phase: wentToOT ? 'overtime' : 'half2',
      scoreA,
      scoreB,
      playByPlay: [...currentMap.playByPlay, h2Entry],
    };

    if (wentToOT) {
      if (!updatedMap.tacticalChoiceUsed) {
        return promptOrApplyTacticalDecision(session, updatedMap, 'overtime', player, modeConfig, rng);
      }
      return {
        ...session,
        currentMap: updatedMap,
        pendingTacticalDecision: null,
      };
    }

    return finalizeCurrentMap(session, updatedMap, rng);
  }

  // Overtime phase (MR3: 3 rounds per side, first to +4 wins; +3:+3 triggers another OT)
  const otBonus = sumTalentHook(player.talentIds, 'overtimeBonus');
  const otWinProb = resolveHalfWinProbability(
    baseMapWinProb + otBonus,
    currentMap.tacticalWinProbDelta,
    currentMap.iglReadTriggered,
  );
  const otRoundWinProb = mapWinProbToRoundWinProb(otWinProb, halfRounds);

  let scoreA = currentMap.scoreA;
  let scoreB = currentMap.scoreB;
  let overtimeCount = currentMap.overtimeCount;

  while (true) {
    overtimeCount += 1;
    const target = halfRounds + (overtimeCount - 1) * 3 + 4;
    const tiePoint = halfRounds + overtimeCount * 3;

    while (scoreA < target && scoreB < target && !(scoreA === tiePoint && scoreB === tiePoint)) {
      if (rng() < otRoundWinProb) scoreA += 1;
      else scoreB += 1;
    }

    if (scoreA === target || scoreB === target) {
      break;
    }
  }

  const otWinnerName = scoreA > scoreB ? session.teamAName : session.teamBName;
  const otEntry: FinalPlayByPlayEntry = {
    mapIndex: session.currentMapIndex,
    map: currentMap.map,
    phase: 'overtime',
    scoreA,
    scoreB,
    highlightPlayer: scoreA > scoreB ? player.id : (session.rosterB[0]?.name ?? session.teamBName),
    teamId: scoreA > scoreB ? session.teamAId : session.teamBId,
    summary: `${currentMap.map} 历经 ${overtimeCount} 个加时分出胜负 (${scoreA}:${scoreB})，${otWinnerName} 险胜`,
  };

  return finalizeCurrentMap(
    session,
    {
      ...currentMap,
      scoreA,
      scoreB,
      overtimeCount,
      playByPlay: [...currentMap.playByPlay, otEntry],
    },
    rng,
  );
}

/**
 * Convenience runner that plays a final match to completion (auto-resolving tactical choices if paused).
 */
export function runFinalMatchToCompletion(
  session: FinalMatchSession,
  context: FinalStepContext,
  rng: Rng,
): FinalMatchSession {
  let current = session;
  let guard = 0;
  while (current.status !== 'completed' && guard < 100) {
    const choiceId = current.pendingTacticalDecision?.options[0]?.id;
    current = stepFinalMatch(current, context, rng, choiceId);
    guard += 1;
  }
  return current;
}
