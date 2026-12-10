import { ACHIEVEMENTS, getEraByYear } from '../data';
import type {
  AnnualSummaryRecord,
  CareerSealTier,
  CareerState,
  CareerSummaryData,
  HltvAnnualResult,
  HltvNotableStat,
  HltvPersonalStatBar,
  HltvTop20PosterData,
  TournamentRecord,
} from '../types';
import { getTeamById, getTeamSnapshotForYear } from './matchEngine';
import { selectCareerEpitaph } from './narrative';
import { type Rng, weightedPick } from './prng';
import { clamp, round1, round2 } from './ratingEngine';
import { compareSimDate } from './simulator';

const SCORE_FOR_TOP1 = 80;
const SCORE_FOR_TOP20 = 31;
const UNRANKED_CUTOFF_SCORE = 27;
const RANK_WINDOW_SIGMA = 0.85;
const RANK_WINDOW_RADIUS = 2;
const MIN_T1_EVENTS_FOR_TOP20 = 2;
const TOP_K_EVENTS = 6;

export interface AnnualScoreBreakdown {
  annualScore: number;
  t1EventCount: number;
  sampleFactor: number;
  avgT1Rating: number;
  avgPlayoffRating: number;
  effectiveRating: number;
  ratingPoints: number;
  eventPoints: number;
  awardPoints: number;
}

function isPlayoffStageName(stage: string): boolean {
  const lower = stage.toLowerCase();
  return (
    lower.includes('playoff') ||
    lower.includes('quarter') ||
    lower.includes('semi') ||
    lower.includes('final')
  );
}

function getEventPlacementPoints(record: TournamentRecord): number {
  if (record.tier === 'MAJOR') {
    if (record.placement === '1st') return 9;
    if (record.placement === '2nd') return 6;
    if (record.placement === '3rd-4th') return 4;
    if (record.placement === '5th-8th') return 2.5;
    return 0.8;
  }
  if (record.lodLevel === 3) {
    if (record.placement === '1st') return 6.5;
    if (record.placement === '2nd') return 4.5;
    if (record.placement === '3rd-4th') return 2.8;
    if (record.placement === '5th-8th') return 1.5;
    return 0.5;
  }
  if (record.placement === '1st') return 5;
  if (record.placement === '2nd') return 3.2;
  if (record.placement === '3rd-4th') return 2;
  if (record.placement === '5th-8th') return 1;
  return 0.3;
}

function extractPlayoffRatings(t1Events: readonly TournamentRecord[]): number[] {
  const ratings: number[] = [];
  for (const event of t1Events) {
    const playoffStages = event.stagesPlayed.filter((s) => isPlayoffStageName(s.stage));
    if (playoffStages.length > 0) {
      for (const stage of playoffStages) {
        ratings.push(stage.playerStats.rating);
      }
    } else if (event.stagesPlayed.length === 0 && event.placement !== 'GroupStage') {
      ratings.push(event.playerStats.rating);
    }
  }
  return ratings;
}

/**
 * Computes V2 HLTV AnnualScore per V2_SPEC.md Phase A1:
 * AnnualScore = S_sample * (P_rating + P_events + P_awards)
 */
export function calculateAnnualScore(
  summary: AnnualSummaryRecord,
  yearTournaments: readonly TournamentRecord[],
): AnnualScoreBreakdown {
  const played = yearTournaments.filter(
    (t) => t.year === summary.year && t.placement !== 'QualifierFailed',
  );
  const t1Events = played.filter((t) => t.tier === 'MAJOR' || t.tier === 'T1');
  const t1EventCount = t1Events.length;

  if (t1EventCount === 0) {
    return {
      annualScore: 0,
      t1EventCount: 0,
      sampleFactor: 0,
      avgT1Rating: 0,
      avgPlayoffRating: 0,
      effectiveRating: 0,
      ratingPoints: 0,
      eventPoints: 0,
      awardPoints: 0,
    };
  }

  const avgT1RatingRaw = t1Events.reduce((acc, t) => acc + t.playerStats.rating, 0) / t1EventCount;
  const playoffRatings = extractPlayoffRatings(t1Events);
  const avgPlayoffRatingRaw =
    playoffRatings.length > 0
      ? playoffRatings.reduce((acc, r) => acc + r, 0) / playoffRatings.length
      : avgT1RatingRaw - 0.04;

  const effectiveRatingRaw = 0.65 * avgT1RatingRaw + 0.35 * avgPlayoffRatingRaw;
  const ratingPointsRaw =
    effectiveRatingRaw >= 1.04
      ? (effectiveRatingRaw - 1.0) * 220
      : (effectiveRatingRaw - 1.04) * 380 + 8.8;

  const weightedEventScores = t1Events
    .map((event) => {
      const contribution = clamp((event.playerStats.rating - 0.85) / 0.3, 0.15, 1.35);
      return getEventPlacementPoints(event) * contribution;
    })
    .sort((a, b) => b - a);
  const eventPointsRaw = weightedEventScores
    .slice(0, TOP_K_EVENTS)
    .reduce((acc, pts) => acc + pts, 0);

  const awardPointsRaw = t1Events.reduce((acc, event) => {
    const base = (event.wonMvp ? 14 : 0) + (event.wonEvp ? 5.5 : 0);
    if (base === 0) return acc;
    return acc + base * (event.tier === 'MAJOR' ? 1.45 : 1.0);
  }, 0);

  if (t1EventCount < MIN_T1_EVENTS_FOR_TOP20) {
    return {
      annualScore: 0,
      t1EventCount,
      sampleFactor: 0,
      avgT1Rating: round2(avgT1RatingRaw),
      avgPlayoffRating: round2(avgPlayoffRatingRaw),
      effectiveRating: round2(effectiveRatingRaw),
      ratingPoints: round2(ratingPointsRaw),
      eventPoints: round2(eventPointsRaw),
      awardPoints: round2(awardPointsRaw),
    };
  }

  const sampleFactorRaw = Math.pow(Math.min(1, t1EventCount / 5), 0.75);
  const rawTotal = sampleFactorRaw * (ratingPointsRaw + eventPointsRaw + awardPointsRaw);

  return {
    annualScore: round2(Math.max(0, rawTotal)),
    t1EventCount,
    sampleFactor: round2(sampleFactorRaw),
    avgT1Rating: round2(avgT1RatingRaw),
    avgPlayoffRating: round2(avgPlayoffRatingRaw),
    effectiveRating: round2(effectiveRatingRaw),
    ratingPoints: round2(ratingPointsRaw),
    eventPoints: round2(eventPointsRaw),
    awardPoints: round2(awardPointsRaw),
  };
}

function estimateStatRank(value: number, average: number, maxVal: number, baseRank: number): number {
  const ratio = clamp((value - average) / Math.max(0.01, maxVal - average), 0, 1);
  const raw = Math.round(20 - ratio * 19);
  return clamp(Math.round(0.6 * raw + 0.4 * baseRank), 1, 20);
}

function buildHltvPosterData(
  state: CareerState,
  summary: AnnualSummaryRecord,
  yearTournaments: readonly TournamentRecord[],
  rank: number,
  annualScore: number,
): HltvTop20PosterData {
  const played = yearTournaments.filter(
    (t) => t.year === summary.year && t.placement !== 'QualifierFailed',
  );
  const t1Events = played.filter((t) => t.tier === 'MAJOR' || t.tier === 'T1');
  const statSource = t1Events.length > 0 ? t1Events : played;

  const avg = (picker: (t: TournamentRecord) => number, fallback: number): number => {
    if (statSource.length === 0) return fallback;
    return statSource.reduce((acc, t) => acc + picker(t), 0) / statSource.length;
  };

  const kpr = round2(avg((t) => t.playerStats.kpr, 0.72));
  const surviving = round1(avg((t) => t.playerStats.surviving, 34.0));
  const adr = round1(avg((t) => t.playerStats.adr, 77.5));
  const multiKills = round1(avg((t) => t.playerStats.multiKills, 18.2));
  const kast = round1(avg((t) => t.playerStats.kast, 72.5));
  const roundSwing = round2(avg((t) => t.playerStats.roundSwing, 1.15));
  const rating = round2(avg((t) => t.playerStats.rating, summary.avgT1Rating));

  const personalStats: HltvPersonalStatBar[] = [
    {
      key: 'kpr',
      label: 'KPR',
      value: kpr,
      average: 0.68,
      formattedValue: kpr.toFixed(2),
      min: 0.45,
      max: 0.95,
    },
    {
      key: 'surviving',
      label: 'SURVIVING',
      value: surviving,
      average: 33.0,
      formattedValue: `${surviving.toFixed(1)}%`,
      min: 20,
      max: 50,
    },
    {
      key: 'adr',
      label: 'ADR',
      value: adr,
      average: 73.5,
      formattedValue: adr.toFixed(1),
      min: 55,
      max: 98,
    },
    {
      key: 'multiKills',
      label: 'MULTI-KILLS',
      value: multiKills,
      average: 16.5,
      formattedValue: `${multiKills.toFixed(1)}%`,
      min: 8,
      max: 28,
    },
    {
      key: 'kast',
      label: 'KAST',
      value: kast,
      average: 70.5,
      formattedValue: `${kast.toFixed(1)}%`,
      min: 58,
      max: 82,
    },
    {
      key: 'roundSwing',
      label: 'ROUND SWING',
      value: roundSwing,
      average: 0.0,
      formattedValue: `${roundSwing >= 0 ? '+' : ''}${roundSwing.toFixed(2)}%`,
      min: -3.0,
      max: 4.0,
    },
    {
      key: 'rating',
      label: 'RATING',
      value: rating,
      average: 1.0,
      formattedValue: rating.toFixed(2),
      min: 0.8,
      max: 1.4,
      highlight: true,
    },
  ];

  const podiumSource = t1Events.length > 0 ? t1Events : played;
  const mvpAwards = podiumSource.filter((t) => t.wonMvp).map((t) => t.tournamentName);
  const evpAwards = podiumSource.filter((t) => t.wonEvp).map((t) => t.tournamentName);

  const notableTeamAchievements = {
    first: podiumSource.filter((t) => t.placement === '1st').map((t) => t.tournamentName),
    second: podiumSource.filter((t) => t.placement === '2nd').map((t) => t.tournamentName),
    third: podiumSource.filter((t) => t.placement === '3rd-4th').map((t) => t.tournamentName),
  };

  // Build 6-10 ranked notable stats (top maps + Big Event & Major core stats)
  const mapAccum = new Map<string, { sum: number; count: number }>();
  for (const t of statSource) {
    for (const mr of t.mapRatings) {
      const prev = mapAccum.get(mr.map) ?? { sum: 0, count: 0 };
      prev.sum += mr.rating;
      prev.count += 1;
      mapAccum.set(mr.map, prev);
    }
  }

  const topMaps = [...mapAccum.entries()]
    .map(([map, agg]) => ({ map, rating: round2(agg.sum / agg.count) }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 3);

  const notableStats: HltvNotableStat[] = [];
  for (const entry of topMaps) {
    notableStats.push({
      label: `${entry.rating.toFixed(2)} rating on ${entry.map}`,
      rankLabel: `#${estimateStatRank(entry.rating, 1.0, 1.38, rank)}`,
    });
  }

  const majorEvents = t1Events.filter((t) => t.tier === 'MAJOR');
  if (majorEvents.length > 0) {
    const majorRating = round2(
      majorEvents.reduce((acc, t) => acc + t.playerStats.rating, 0) / majorEvents.length,
    );
    notableStats.push({
      label: `${majorRating.toFixed(2)} rating at Majors`,
      rankLabel: `#${estimateStatRank(majorRating, 1.0, 1.38, rank)}`,
    });
  }

  const statCandidates: HltvNotableStat[] = [
    {
      label: `${rating.toFixed(2)} Big Events rating`,
      rankLabel: `#${estimateStatRank(rating, 1.0, 1.35, rank)}`,
    },
    {
      label: `${adr.toFixed(1)} ADR in Big Events`,
      rankLabel: `#${estimateStatRank(adr, 73.5, 95, rank)}`,
    },
    {
      label: `${kpr.toFixed(2)} kills per round`,
      rankLabel: `#${estimateStatRank(kpr, 0.68, 0.92, rank)}`,
    },
    {
      label: `${kast.toFixed(1)}% KAST consistency`,
      rankLabel: `#${estimateStatRank(kast, 70.5, 80, rank)}`,
    },
    {
      label: `${roundSwing >= 0 ? '+' : ''}${roundSwing.toFixed(2)}% Round Swing`,
      rankLabel: `#${estimateStatRank(roundSwing, 0, 3.6, rank)}`,
    },
    {
      label: `${multiKills.toFixed(1)}% multi-kill rounds`,
      rankLabel: `#${estimateStatRank(multiKills, 16.5, 26, rank)}`,
    },
    {
      label: `${surviving.toFixed(1)}% round survival`,
      rankLabel: `#${estimateStatRank(surviving, 33, 46, rank)}`,
    },
  ];

  for (const item of statCandidates) {
    if (notableStats.length >= 8) break;
    notableStats.push(item);
  }

  const team = getTeamById(summary.teamId);

  return {
    year: summary.year,
    rank,
    annualScore,
    gameVersion: summary.gameVersion,
    playerId: state.player.id,
    realName: state.player.realName,
    countryCode: state.player.countryCode,
    age: summary.age,
    teamId: team.id,
    teamName: team.name,
    teamShortName: team.shortName,
    mvpAwards,
    evpAwards,
    notableTeamAchievements,
    personalStats,
    notableStats: notableStats.slice(0, 10),
  };
}

/**
 * Evaluates HLTV Top 20 placement for a completed season via a tightened +/-2 Gaussian rank window.
 */
export function evaluateHltvTop20(
  state: CareerState,
  summary: AnnualSummaryRecord,
  rng: Rng,
): HltvAnnualResult {
  const yearTournaments = state.tournaments.filter((t) => t.year === summary.year);
  const breakdown = calculateAnnualScore(summary, yearTournaments);
  const { annualScore } = breakdown;

  if (breakdown.t1EventCount < MIN_T1_EVENTS_FOR_TOP20 || annualScore < UNRANKED_CUTOFF_SCORE) {
    return {
      year: summary.year,
      gameVersion: summary.gameVersion,
      annualScore,
      expectedRank: null,
      rank: null,
      poster: null,
    };
  }

  const minAllowedRank = breakdown.avgT1Rating < 1.0 ? 11 : 1;
  const continuousRank = clamp(
    1 + ((SCORE_FOR_TOP1 - annualScore) / (SCORE_FOR_TOP1 - SCORE_FOR_TOP20)) * 19,
    minAllowedRank === 1 ? 0.5 : minAllowedRank,
    22,
  );
  const center = Math.round(continuousRank);
  const expectedRank = center <= 20 ? clamp(center, minAllowedRank, 20) : null;

  const rankWeights = new Map<number | null, number>();
  for (let delta = -RANK_WINDOW_RADIUS; delta <= RANK_WINDOW_RADIUS; delta += 1) {
    const candidate = center + delta;
    if (candidate < minAllowedRank) continue;
    const weight = Math.exp(-0.5 * Math.pow((candidate - continuousRank) / RANK_WINDOW_SIGMA, 2));
    const bucket: number | null = candidate <= 20 ? candidate : null;
    rankWeights.set(bucket, (rankWeights.get(bucket) ?? 0) + weight);
  }

  const pickedRank = weightedPick(
    [...rankWeights.entries()].map(([item, weight]) => ({ item, weight })),
    rng,
  );

  const poster =
    pickedRank !== null
      ? buildHltvPosterData(state, summary, yearTournaments, pickedRank, annualScore)
      : null;

  return {
    year: summary.year,
    gameVersion: summary.gameVersion,
    annualScore,
    expectedRank,
    rank: pickedRank,
    poster,
  };
}

// ---------------------------------------------------------------------------
// Achievements Evaluator (with exclusiveGroup mutual exclusion) & Career Summary
// ---------------------------------------------------------------------------

const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((ach) => [ach.id, ach]));

function teamRosterContains(teamId: string, year: number, memberName: string): boolean {
  const snap = getTeamSnapshotForYear(teamId, year);
  const lower = memberName.toLowerCase();
  return snap.coreRoster.some((name) => name.toLowerCase() === lower);
}

/**
 * Filters achievement IDs to whitelist-only, deduplicated entries, strictly enforcing
 * at most one unlocked achievement per exclusiveGroup.
 */
export function enforceExclusiveAchievementGroups(candidateIds: readonly string[]): string[] {
  const unlocked: string[] = [];
  const seenIds = new Set<string>();
  const usedGroups = new Set<string>();

  for (const id of candidateIds) {
    if (seenIds.has(id)) continue;
    const cfg = ACHIEVEMENT_MAP.get(id);
    if (!cfg) continue;
    if (cfg.exclusiveGroup) {
      if (usedGroups.has(cfg.exclusiveGroup)) continue;
      usedGroups.add(cfg.exclusiveGroup);
    }
    seenIds.add(id);
    unlocked.push(id);
  }

  return unlocked;
}

export function evaluateCareerAchievements(
  state: CareerState,
  hltvResults: readonly HltvAnnualResult[],
): string[] {
  const played = state.tournaments.filter((t) => t.placement !== 'QualifierFailed');
  const majorWins = played.filter((t) => t.tier === 'MAJOR' && t.placement === '1st');
  const topTierWins = played.filter(
    (t) => (t.tier === 'MAJOR' || t.tier === 'T1') && t.placement === '1st',
  );
  const rankedHltv = hltvResults.filter((r) => r.rank !== null);

  const rawUnlocked: string[] = [];

  // 1. fix_niko_cologne_2026
  const fixedNikoCologne = played.some(
    (t) =>
      t.year === 2026 &&
      t.placement === '1st' &&
      t.tournamentId.includes('cologne') &&
      teamRosterContains(t.teamId, 2026, 'NiKo'),
  );
  if (fixedNikoCologne) rawUnlocked.push('fix_niko_cologne_2026');

  // 2. bench_twistzz_no_mountain
  const coupedTwistzz =
    state.worldlineFlags.includes('bench_twistzz_no_mountain') ||
    (state.worldlineFlags.includes('roster_coup_triggered') &&
      state.gapEvents.some(
        (ev) =>
          ev.effectsApplied.worldlineFlag === 'roster_coup_triggered' &&
          teamRosterContains(ev.context.teamId, ev.date.year, 'Twistzz'),
      ));
  if (coupedTwistzz) rawUnlocked.push('bench_twistzz_no_mountain');

  // 3. cncs_major_champion
  if (state.player.countryCode === 'CN' && majorWins.length > 0) {
    rawUnlocked.push('cncs_major_champion');
  }

  // 4. apac_major_champion
  if (majorWins.some((t) => getTeamById(t.teamId).region === 'APAC')) {
    rawUnlocked.push('apac_major_champion');
  }

  // 5. grand_slam_dynasty
  if (topTierWins.length >= 4) {
    rawUnlocked.push('grand_slam_dynasty');
  }

  // 6. hltv_top1_crowned
  if (rankedHltv.some((r) => r.rank === 1)) {
    rawUnlocked.push('hltv_top1_crowned');
  }

  // 7. igl_major_mastermind (must have been IGL at the time of the Major title)
  if (state.player.isIGL && majorWins.length > 0) {
    const iglConvertEvent = state.gapEvents.find((ev) => ev.effectsApplied.setIGL === true);
    const wonMajorAsIgl = !iglConvertEvent
      ? true
      : majorWins.some(
          (t) =>
            compareSimDate(
              { year: t.year, month: t.month, period: t.period },
              iglConvertEvent.date,
            ) >= 0,
        );
    if (wonMajorAsIgl) {
      rawUnlocked.push('igl_major_mastermind');
    }
  }

  // 8. bo5_budapest_champion
  if (majorWins.some((t) => t.year >= 2025 && t.finalFormat === 'BO5')) {
    rawUnlocked.push('bo5_budapest_champion');
  }

  // 9. cs2_era_survivor
  const hadCsgoTop20 = rankedHltv.some(
    (r) => r.gameVersion === 'CSGO' || (getEraByYear(r.year)?.gameVersion ?? 'CS2') === 'CSGO',
  );
  const hadCs2Top20 = rankedHltv.some(
    (r) => r.gameVersion === 'CS2' || (getEraByYear(r.year)?.gameVersion ?? 'CSGO') === 'CS2',
  );
  if (hadCsgoTop20 && hadCs2Top20) {
    rawUnlocked.push('cs2_era_survivor');
  }

  // 10. active_legend_2027
  if (state.retirementReason === 'timeline_cap_2027' && state.activeLegendStatus === 'active_legend') {
    rawUnlocked.push('active_legend_2027');
  }

  // 11 & 12. loyalty_group (one_club_man / global_mercenary)
  const uniqueTeamIds = [...new Set(state.teamHistory.map((stint) => stint.teamId))];
  const uniqueRegions = new Set(uniqueTeamIds.map((id) => getTeamById(id).region));
  if (uniqueTeamIds.length === 1 && (played.length >= 1 || state.annualSummaries.length >= 1)) {
    rawUnlocked.push('one_club_man');
  }
  if (uniqueTeamIds.length >= 5 && uniqueRegions.size >= 2) {
    rawUnlocked.push('global_mercenary');
  }

  // 13. major_mvp_award
  if (played.some((t) => t.tier === 'MAJOR' && t.wonMvp)) {
    rawUnlocked.push('major_mvp_award');
  }

  // 14. life_game_hero
  const hadBigStageLifeGame = played.some((t) => {
    if (t.tier !== 'MAJOR' && t.tier !== 'T1') return false;
    if (t.playerStats.rating >= 1.5) return true;
    if (t.mapRatings.some((m) => m.rating >= 1.5)) return true;
    if (
      t.finalMatch?.completedMaps.some((m) =>
        m.playerStats.some((line) => line.isPlayer && line.rating >= 1.5),
      )
    ) {
      return true;
    }
    return false;
  });
  if (hadBigStageLifeGame) rawUnlocked.push('life_game_hero');

  // 15. stage_choker_050
  const hadStageChoke = played.some((t) => {
    if (t.tier !== 'MAJOR' && t.tier !== 'T1') return false;
    const playoffStageChoke = t.stagesPlayed.some(
      (s) => isPlayoffStageName(s.stage) && s.playerStats.rating < 0.55,
    );
    const finalMapChoke =
      t.finalMatch?.completedMaps.some((m) =>
        m.playerStats.some((line) => line.isPlayer && line.rating < 0.55),
      ) ?? false;
    return playoffStageChoke || finalMapChoke;
  });
  if (hadStageChoke) rawUnlocked.push('stage_choker_050');

  // 16. empty_frag_king
  const hadEmptyFragFinal = played.some(
    (t) =>
      (t.tier === 'MAJOR' || t.tier === 'T1') &&
      t.placement === '2nd' &&
      t.playerStats.rating >= 1.25,
  );
  if (hadEmptyFragFinal) rawUnlocked.push('empty_frag_king');

  // 17. language_barrier_cleared
  const isNonWestern = state.player.region === 'APAC' || state.player.region === 'CIS';
  if (isNonWestern && topTierWins.some((t) => getTeamById(t.teamId).isInternational)) {
    rawUnlocked.push('language_barrier_cleared');
  }

  // 18. dark_horse_qualifier
  const qualifiedMajorPlayoffs = played.some(
    (t) =>
      t.tier === 'MAJOR' &&
      t.qualifiedViaQualifier &&
      (t.placement === '1st' ||
        t.placement === '2nd' ||
        t.placement === '3rd-4th' ||
        t.placement === '5th-8th'),
  );
  if (qualifiedMajorPlayoffs) rawUnlocked.push('dark_horse_qualifier');

  // 19, 20, 21. retirement_style exclusive group (ordered by specificity)
  if (
    state.retirementReason === 'abrupt_vac' ||
    state.retirementReason === 'abrupt_switch_game' ||
    state.retirementReason === 'abrupt_matchfix'
  ) {
    rawUnlocked.push('retired_abstract_ending');
  }
  if (state.yearsRefusedRetirement >= 2 && state.player.age >= 32) {
    rawUnlocked.push('cs_pension_collector');
  }
  if (state.retirementReason === 'graceful_retirement') {
    rawUnlocked.push('graceful_exit');
  }

  return enforceExclusiveAchievementGroups(rawUnlocked);
}

export function determineCareerSeal(params: {
  honorScore: number;
  majorTitles: number;
  t1Titles: number;
  hltvTop1Count: number;
  hltvTop20Appearances: number;
  careerAvgRating: number;
  totalTournaments: number;
}): CareerSealTier {
  const {
    honorScore,
    majorTitles,
    t1Titles,
    hltvTop1Count,
    hltvTop20Appearances,
    careerAvgRating,
    totalTournaments,
  } = params;

  if (honorScore >= 170 || (majorTitles >= 3 && hltvTop1Count >= 1)) {
    return 'GOAT';
  }
  if (honorScore >= 110 || majorTitles >= 2 || hltvTop1Count >= 1) {
    return 'HALL OF FAME';
  }
  if (honorScore >= 65 || majorTitles >= 1 || t1Titles >= 2) {
    return 'TOP TIER LEGEND';
  }
  if (honorScore >= 32 || hltvTop20Appearances >= 1 || careerAvgRating >= 1.06) {
    return 'STAR PRO';
  }
  if (totalTournaments >= 4 && careerAvgRating >= 0.88) {
    return 'JOURNEYMAN';
  }
  return 'BENCH WARMER';
}

export function evaluateCareerSummary(
  state: CareerState,
  hltvResults: readonly HltvAnnualResult[],
  rng: Rng,
): CareerSummaryData {
  const played = state.tournaments.filter((t) => t.placement !== 'QualifierFailed');
  const careerAvgRating =
    played.length > 0
      ? round2(played.reduce((acc, t) => acc + t.playerStats.rating, 0) / played.length)
      : 1.0;

  const majorTitles = played.filter((t) => t.tier === 'MAJOR' && t.placement === '1st').length;
  const t1Titles = played.filter(
    (t) => (t.tier === 'MAJOR' || t.tier === 'T1') && t.placement === '1st',
  ).length;
  const mvpCount = played.filter((t) => t.wonMvp).length;
  const evpCount = played.filter((t) => t.wonEvp).length;

  const ranked = hltvResults.filter((r): r is HltvAnnualResult & { rank: number } => r.rank !== null);
  const hltvTop1Count = ranked.filter((r) => r.rank === 1).length;
  const hltvTop5Count = ranked.filter((r) => r.rank <= 5).length;
  const hltvTop20Appearances = ranked.length;
  const bestHltvRank = ranked.length > 0 ? Math.min(...ranked.map((r) => r.rank)) : null;

  const honorScore = round1(
    majorTitles * 38 +
      (t1Titles - majorTitles) * 14 +
      mvpCount * 18 +
      evpCount * 7 +
      hltvTop1Count * 32 +
      hltvTop5Count * 14 +
      hltvTop20Appearances * 7 +
      Math.max(0, (careerAvgRating - 0.95) * 80) +
      (state.activeLegendStatus === 'active_legend' ? 12 : 0),
  );

  const seal = determineCareerSeal({
    honorScore,
    majorTitles,
    t1Titles,
    hltvTop1Count,
    hltvTop20Appearances,
    careerAvgRating,
    totalTournaments: played.length,
  });

  const lastTeam = getTeamById(state.currentTeamId);
  const epitaph = selectCareerEpitaph(
    seal,
    {
      id: state.player.id,
      team: lastTeam.name,
      rating: careerAvgRating,
    },
    rng,
  );

  const unlockedAchievementIds = evaluateCareerAchievements(state, hltvResults);
  const unlockedWorldlineIds = unlockedAchievementIds.filter(
    (id) => ACHIEVEMENT_MAP.get(id)?.scope === 'worldline',
  );
  const unlockedLocalIds = unlockedAchievementIds.filter(
    (id) => ACHIEVEMENT_MAP.get(id)?.scope === 'local',
  );

  return {
    seal,
    honorScore,
    epitaph,
    careerAvgRating,
    totalTournaments: played.length,
    t1Titles,
    majorTitles,
    mvpCount,
    evpCount,
    bestHltvRank,
    hltvTop20Appearances,
    hltvResults: [...hltvResults],
    unlockedAchievementIds,
    unlockedWorldlineIds,
    unlockedLocalIds,
  };
}
