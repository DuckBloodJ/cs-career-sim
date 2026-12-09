import { create } from 'zustand';
import {
  createCareer,
  createRng,
  evaluateCareerSummary,
  evaluateHltvTop20,
  generateTournamentNarrative,
  getTeamById,
  renderGapEventNarrative,
  stepCareer,
} from '../engine';
import type {
  ActiveView,
  CareerLogEntry,
  CareerLogSeverity,
  CareerSetupInput,
  CareerState,
  CareerStepInput,
  CareerStepResult,
  CareerSummaryData,
  HallOfFameEntry,
  HltvAnnualResult,
  HltvTop20PosterData,
  TournamentRecord,
} from '../types';
import { type MetaStore, useMetaStore } from './metaStore';

export interface CareerStoreState {
  view: ActiveView;
  career: CareerState | null;
  logsByYear: Record<number, CareerLogEntry[]>;
  yearsVisited: number[];
  selectedYear: number | null;
  hltvHistory: HltvAnnualResult[];
  activeTop20Modal: HltvTop20PosterData | null;
  summary: CareerSummaryData | null;
  autoPlay: boolean;
  playbackSpeed: 1 | 2;
  skipAnimations: boolean;
  muted: boolean;
  consentWorldlineUpload: boolean;
  sessionToken: string | null;
  logSequence: number;

  startCareer: (input: CareerSetupInput) => CareerState;
  advanceStep: (input?: CareerStepInput) => CareerStepResult | null;
  selectYear: (year: number) => void;
  dismissTop20Modal: () => void;
  setAutoPlay: (autoPlay: boolean) => void;
  setPlaybackSpeed: (speed: 1 | 2) => void;
  toggleSkipAnimations: () => void;
  toggleMuted: () => void;
  setConsentWorldlineUpload: (consent: boolean) => void;
  setSessionToken: (token: string | null) => void;
  resetCareer: () => void;
}

function resolveTournamentSeverity(record: TournamentRecord, isSoftFoot: boolean): CareerLogSeverity {
  if (record.placement === 'QualifierFailed' || isSoftFoot) return 'negative';
  if (record.lodLevel === 3) return 'major';
  if (record.lodLevel === 2) return 't1';
  return 't2';
}

function prependLogsByYear(
  existing: Record<number, CareerLogEntry[]>,
  entriesInOrder: readonly CareerLogEntry[],
): Record<number, CareerLogEntry[]> {
  if (entriesInOrder.length === 0) return existing;
  const next: Record<number, CareerLogEntry[]> = { ...existing };
  for (const entry of entriesInOrder) {
    const prevList = next[entry.year] ?? [];
    next[entry.year] = [entry, ...prevList];
  }
  return next;
}

function mergeYearsVisited(existing: readonly number[], additions: readonly number[]): number[] {
  const set = new Set(existing);
  for (const y of additions) set.add(y);
  return [...set].sort((a, b) => a - b);
}

function buildHallOfFameEntry(state: CareerState, summary: CareerSummaryData): HallOfFameEntry {
  const lastTeam = getTeamById(state.currentTeamId);
  return {
    id: `${state.seed}_${state.player.id}_${state.currentDate.year}_${state.tournaments.length}`,
    playerId: state.player.id,
    realName: state.player.realName,
    countryCode: state.player.countryCode,
    region: state.player.region,
    tRole: state.player.tRole,
    ctRole: state.player.ctRole,
    isIGL: state.player.isIGL,
    debutYear: state.player.debutYear,
    endYear: state.currentDate.year,
    finalAge: state.player.age,
    seal: summary.seal,
    honorScore: summary.honorScore,
    careerAvgRating: summary.careerAvgRating,
    majorTitles: summary.majorTitles,
    t1Titles: summary.t1Titles,
    mvpCount: summary.mvpCount,
    bestHltvRank: summary.bestHltvRank,
    lastTeamId: lastTeam.id,
    lastTeamName: lastTeam.name,
    retirementReason: state.retirementReason,
    activeLegendStatus: state.activeLegendStatus,
    createdAt: new Date().toISOString(),
  };
}

export function createCareerStore(metaStore: MetaStore = useMetaStore) {
  return create<CareerStoreState>((set, get) => ({
    view: 'setup',
    career: null,
    logsByYear: {},
    yearsVisited: [],
    selectedYear: null,
    hltvHistory: [],
    activeTop20Modal: null,
    summary: null,
    autoPlay: false,
    playbackSpeed: 1,
    skipAnimations: false,
    muted: false,
    consentWorldlineUpload: true,
    sessionToken: null,
    logSequence: 0,

    startCareer: (input) => {
      const state = createCareer(input);
      const debutYear = state.currentDate.year;
      const team = getTeamById(state.currentTeamId);
      const iglTag = state.player.isIGL ? ' / IGL' : '';
      const debutEntry: CareerLogEntry = {
        id: 'log_1',
        year: debutYear,
        date: state.currentDate,
        kind: 'gap_event',
        severity: 'event',
        title: `${debutYear} 赛季正式出道`,
        body: `${state.player.id} 加盟 ${team.name}（${state.player.tRole} / ${state.player.ctRole}${iglTag}），开启职业 CS 征程。`,
        quotes: [],
      };

      set({
        view: 'career',
        career: state,
        logsByYear: { [debutYear]: [debutEntry] },
        yearsVisited: [debutYear],
        selectedYear: debutYear,
        hltvHistory: [],
        activeTop20Modal: null,
        summary: null,
        autoPlay: false,
        logSequence: 1,
      });

      return state;
    },

    advanceStep: (input = {}) => {
      const current = get();
      if (!current.career || current.career.status === 'finished') {
        return null;
      }

      const localHistoryCounts = metaStore.getState().eventHistoryCounts;
      const result = stepCareer(current.career, {
        ...input,
        localHistoryCounts: input.localHistoryCounts ?? localHistoryCounts,
      });

      const subRng = createRng((result.state.rngState ^ 0x9e3779b9) >>> 0);
      let seq = current.logSequence;
      const nextId = () => {
        seq += 1;
        return `log_${seq}`;
      };

      const newLogs: CareerLogEntry[] = [];
      const touchedYears: number[] = [result.state.currentDate.year];

      for (const gap of result.gapEvents) {
        const rendered = renderGapEventNarrative(
          gap,
          result.state.player,
          result.state.yearsRefusedRetirement,
          subRng,
        );
        touchedYears.push(gap.date.year);
        newLogs.push({
          id: nextId(),
          year: gap.date.year,
          date: gap.date,
          kind: 'gap_event',
          severity: 'event',
          title: rendered.title,
          body: rendered.body,
          eventId: gap.eventId,
          quotes: rendered.quotes,
        });
      }

      if (result.tournament) {
        const record = result.tournament;
        const rendered = generateTournamentNarrative(
          record,
          result.state.player,
          result.state.yearsRefusedRetirement,
          subRng,
        );
        touchedYears.push(record.year);
        newLogs.push({
          id: nextId(),
          year: record.year,
          date: { year: record.year, month: record.month, period: record.period },
          kind: record.placement === 'QualifierFailed' ? 'qualifier_failed' : 'tournament',
          severity: resolveTournamentSeverity(record, rendered.tone === 'soft_foot'),
          title: rendered.title,
          body: rendered.body,
          rating: record.playerStats.rating,
          placement: record.placement,
          tournamentId: record.tournamentId,
          quotes: rendered.quotes,
        });
      }

      let nextHltvHistory = current.hltvHistory;
      let nextTop20Modal = current.activeTop20Modal;

      if (result.annualSummary) {
        const annual = result.annualSummary;
        const team = getTeamById(annual.teamId);
        touchedYears.push(annual.year);
        newLogs.push({
          id: nextId(),
          year: annual.year,
          date: { year: annual.year, month: 12, period: 'late' },
          kind: 'annual_review',
          severity: 'annual',
          title: `${annual.year} 赛季年度总结`,
          body: `代表 ${team.name} 出战 ${annual.tournamentsPlayed} 项正赛，年度平均 Rating ${annual.avgRating.toFixed(2)}，收获 ${annual.titles} 冠（Major ${annual.majorTitles} 冠）。`,
          rating: annual.avgRating,
          quotes: [],
        });

        const hltvResult = evaluateHltvTop20(result.state, annual, subRng);
        nextHltvHistory = [...current.hltvHistory, hltvResult];

        if (hltvResult.rank !== null && hltvResult.poster) {
          nextTop20Modal = hltvResult.poster;
          newLogs.push({
            id: nextId(),
            year: annual.year,
            date: { year: annual.year, month: 12, period: 'late' },
            kind: 'hltv_top20',
            severity: 'major',
            title: `HLTV TOP 20 (${annual.year}) - #${hltvResult.rank}`,
            body: `${result.state.player.id} 凭借 ${annual.avgT1Rating.toFixed(2)} 的顶级大赛均分入选 ${annual.year} 年度 HLTV TOP 20，位列世界第 #${hltvResult.rank}。`,
            rating: annual.avgT1Rating,
            quotes: [],
          });
        }
      }

      let nextView: ActiveView = current.view;
      let nextSummary = current.summary;
      let nextAutoPlay = current.autoPlay;

      if (result.kind === 'final_started') {
        nextView = 'final';
      } else if (result.kind === 'final_completed') {
        nextView = 'career';
      }

      if (
        result.state.pendingDecision !== null ||
        Boolean(result.state.activeFinal?.pendingTacticalDecision)
      ) {
        nextAutoPlay = false;
      }

      if (result.kind === 'career_finished') {
        nextSummary = evaluateCareerSummary(result.state, nextHltvHistory, subRng);
        const endYear = result.state.currentDate.year;
        touchedYears.push(endYear);
        newLogs.push({
          id: nextId(),
          year: endYear,
          date: result.state.currentDate,
          kind: 'career_end',
          severity: nextSummary.majorTitles > 0 ? 'major' : 'annual',
          title: `生涯定格 - ${nextSummary.seal}`,
          body: nextSummary.epitaph.text,
          rating: nextSummary.careerAvgRating,
          quotes: [nextSummary.epitaph],
        });

        const hofEntry = buildHallOfFameEntry(result.state, nextSummary);
        metaStore
          .getState()
          .recordCareerCompletion(
            hofEntry,
            nextSummary.unlockedAchievementIds,
            result.state.triggeredEventIds,
          );

        nextView = 'summary';
        nextAutoPlay = false;
      }

      const logsByYear = prependLogsByYear(current.logsByYear, newLogs);
      const yearsVisited = mergeYearsVisited(current.yearsVisited, touchedYears);
      const latestLogYear =
        newLogs.length > 0 ? newLogs[newLogs.length - 1]!.year : result.state.currentDate.year;

      set({
        view: nextView,
        career: result.state,
        logsByYear,
        yearsVisited,
        selectedYear: latestLogYear,
        hltvHistory: nextHltvHistory,
        activeTop20Modal: nextTop20Modal,
        summary: nextSummary,
        autoPlay: nextAutoPlay,
        logSequence: seq,
      });

      return result;
    },

    selectYear: (year) => {
      const current = get();
      if (current.yearsVisited.includes(year)) {
        set({ selectedYear: year });
      }
    },

    dismissTop20Modal: () => set({ activeTop20Modal: null }),

    setAutoPlay: (autoPlay) => set({ autoPlay }),

    setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),

    toggleSkipAnimations: () => set((s) => ({ skipAnimations: !s.skipAnimations })),

    toggleMuted: () => set((s) => ({ muted: !s.muted })),

    setConsentWorldlineUpload: (consentWorldlineUpload) => set({ consentWorldlineUpload }),

    setSessionToken: (sessionToken) => set({ sessionToken }),

    resetCareer: () =>
      set({
        view: 'setup',
        career: null,
        logsByYear: {},
        yearsVisited: [],
        selectedYear: null,
        hltvHistory: [],
        activeTop20Modal: null,
        summary: null,
        autoPlay: false,
        sessionToken: null,
        logSequence: 0,
      }),
  }));
}

export type CareerStore = ReturnType<typeof createCareerStore>;

export const useCareerStore = createCareerStore();
