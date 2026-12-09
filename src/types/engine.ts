import type {
  CTRole,
  GameEventConfig,
  GameVersion,
  HiddenAttributes,
  HistoricalEraEvent,
  HistoricalEventScope,
  InviteRule,
  Period,
  PlayerAttributes,
  Region,
  TRole,
  TeamTier,
  TournamentFormat,
  TournamentTier,
} from './index';

export type GameMode = 'steer' | 'destiny';

export interface ModeConfig {
  mode: GameMode;
  pauseOnCareerDecision: boolean;
  pauseOnFinalTactics: boolean;
  pauseOnRetirementPrompt: boolean;
  pauseOnTransferOffer: boolean;
}

export interface SimDate {
  year: number;
  month: number;
  period: Period;
}

export type FormBranch = 'normal' | 'life_game' | 'soft_foot';
export type FormTier = 'S' | 'A' | 'B' | 'C';

export interface FormSample {
  multiplier: number;
  branch: FormBranch;
  tier: FormTier;
}

export interface PlayerMatchStats {
  kills: number;
  deaths: number;
  kpr: number;
  surviving: number;
  adr: number;
  multiKills: number;
  kast: number;
  roundSwing: number;
  rating: number;
  formTier: FormTier;
  formBranch: FormBranch;
}

export interface ScoreboardPlayerLine extends PlayerMatchStats {
  playerId: string;
  name: string;
  countryCode: string;
  teamId: string;
  isPlayer: boolean;
}

export interface PlayerProfile {
  id: string;
  realName?: string;
  region: Region;
  countryCode: string;
  tRole: TRole;
  ctRole: CTRole;
  isIGL: boolean;
  age: number;
  debutYear: number;
  attributes: PlayerAttributes;
  peakAttributes: PlayerAttributes;
  hidden: HiddenAttributes;
  talentIds: string[];
  languageBarrierCleared: boolean;
}

export type TournamentPlacement = '1st' | '2nd' | '3rd-4th' | '5th-8th' | 'GroupStage' | 'QualifierFailed';

export interface MapVetoStep {
  step: number;
  teamId: string | null;
  teamName: string | null;
  action: 'ban' | 'pick' | 'decider';
  map: string;
  text: string;
}

export interface VetoedMap {
  order: number;
  map: string;
  pickedBy: string | null;
}

export interface MapVetoResult {
  format: 'BO3' | 'BO5';
  steps: MapVetoStep[];
  maps: VetoedMap[];
}

export interface FinalPlayByPlayEntry {
  mapIndex: number;
  map: string;
  phase: 'half1' | 'half2' | 'overtime' | 'tactics';
  scoreA: number;
  scoreB: number;
  highlightPlayer: string;
  teamId: string;
  summary: string;
}

export interface FinalTacticalOption {
  id: 'aggressive_execute' | 'default_discipline';
  label: string;
  winProbDelta: number;
  autoWeight: number;
}

export interface PendingFinalTacticalDecision {
  mapIndex: number;
  map: string;
  phase: 'half2' | 'overtime';
  scoreA: number;
  scoreB: number;
  iglReadTriggered: boolean;
  options: FinalTacticalOption[];
}

export interface FinalMapResult {
  order: number;
  map: string;
  pickedBy: string | null;
  scoreA: number;
  scoreB: number;
  half1A: number;
  half1B: number;
  half2A: number;
  half2B: number;
  overtimeA: number;
  overtimeB: number;
  winnerTeamId: string;
  playerStats: ScoreboardPlayerLine[];
  playByPlay: FinalPlayByPlayEntry[];
}

export interface FinalMapInProgress {
  order: number;
  map: string;
  pickedBy: string | null;
  phase: 'half1' | 'half2' | 'overtime';
  half1A: number;
  half1B: number;
  scoreA: number;
  scoreB: number;
  overtimeCount: number;
  playerForm: FormSample;
  playerRatingBase: number;
  teammateForms: FormSample[];
  opponentForms: FormSample[];
  tacticalChoiceUsed: boolean;
  tacticalWinProbDelta: number;
  iglReadTriggered: boolean;
  playByPlay: FinalPlayByPlayEntry[];
}

export interface FinalMatchSession {
  tournamentId: string;
  tournamentName: string;
  year: number;
  gameVersion: GameVersion;
  format: 'BO3' | 'BO5';
  mapsToWin: number;
  teamAId: string;
  teamAName: string;
  teamBId: string;
  teamBName: string;
  rosterA: Array<{ playerId: string; name: string; countryCode: string; isPlayer: boolean }>;
  rosterB: Array<{ playerId: string; name: string; countryCode: string; isPlayer: boolean }>;
  veto: MapVetoResult;
  seriesScoreA: number;
  seriesScoreB: number;
  currentMapIndex: number;
  currentMap: FinalMapInProgress | null;
  completedMaps: FinalMapResult[];
  allMapsStats: ScoreboardPlayerLine[];
  pendingTacticalDecision: PendingFinalTacticalDecision | null;
  status: 'in_progress' | 'completed';
  winnerTeamId: string | null;
  mvpPlayerId: string | null;
}

export interface StagePlayResult {
  stage: string;
  opponentTeamId: string;
  won: boolean;
  scoreFor: number;
  scoreAgainst: number;
  playerStats: PlayerMatchStats;
}

export interface TournamentRecord {
  tournamentId: string;
  tournamentName: string;
  year: number;
  month: number;
  period: Period;
  tier: TournamentTier;
  format?: TournamentFormat;
  lodLevel: 1 | 2 | 3;
  finalFormat: 'BO3' | 'BO5';
  teamId: string;
  qualifiedViaQualifier: boolean;
  placement: TournamentPlacement;
  championId: string;
  finalists: [string, string];
  opponentTeamId: string;
  stagesPlayed: StagePlayResult[];
  playerStats: PlayerMatchStats;
  finalMatch?: FinalMatchSession;
  wonMvp: boolean;
  wonEvp: boolean;
  mapRatings: Array<{ map: string; rating: number }>;
}

export interface TeamOffer {
  teamId: string;
  teamName: string;
  tier: TeamTier;
  region: Region;
  isInternational: boolean;
  basePower: number;
  isRenewal: boolean;
  weight: number;
}

export interface PendingCareerDecision {
  id: string;
  kind: 'career_event' | 'transfer' | 'retirement';
  date: SimDate;
  title: string;
  eventId?: string;
  event?: GameEventConfig;
  historicalEvent?: HistoricalEraEvent;
  offers?: TeamOffer[];
  options: Array<{
    id: string;
    label: string;
    autoWeight: number;
    meta?: Record<string, string | number | boolean>;
  }>;
}

export interface HistoricalEventLogPayload {
  mode: 'involved' | 'observer';
  title: string;
  text: string;
  scope: HistoricalEventScope;
  sourceUrl?: string;
}

export interface GapEventLog {
  date: SimDate;
  eventId: string;
  choiceId?: string;
  effectsApplied: Record<string, number | boolean | string>;
  context: {
    teamId: string;
    oppTeamId?: string;
    map?: string;
    teammate?: string;
    rating: number;
  };
  historical?: HistoricalEventLogPayload;
}

export interface AnnualSummaryRecord {
  year: number;
  age: number;
  teamId: string;
  gameVersion: GameVersion;
  inviteRule: InviteRule;
  tournamentsPlayed: number;
  t1TournamentsPlayed: number;
  avgRating: number;
  avgT1Rating: number;
  titles: number;
  majorTitles: number;
  mvpCount: number;
  evpCount: number;
}

export type RetirementReason =
  | 'graceful_retirement'
  | 'unemployed'
  | 'abrupt_vac'
  | 'abrupt_switch_game'
  | 'abrupt_matchfix'
  | 'timeline_cap_2027';

export type ActiveLegendStatus = 'active_legend' | 'rising_prospect' | null;

export interface TeamStint {
  teamId: string;
  fromYear: number;
  toYear: number;
}

export interface CareerSetupInput {
  mode: GameMode;
  modeConfig?: Partial<ModeConfig>;
  seed: number;
  playerId?: string;
  realName?: string;
  region?: Region;
  countryCode?: string;
  tRole?: TRole;
  ctRole?: CTRole;
  isIGL?: boolean;
  debutYear?: number;
  debutAge?: number;
  allocatedPoints?: Partial<PlayerAttributes>;
  talentIds?: string[];
  initialTeamId?: string;
}

export interface PendingFinalContext {
  tournamentId: string;
  year: number;
  qualifiedViaQualifier: boolean;
  stagesPlayed: StagePlayResult[];
  prelimMapRatings: Array<{ map: string; rating: number }>;
}

export interface CareerState {
  seed: number;
  rngState: number;
  modeConfig: ModeConfig;
  status: 'active' | 'finished';
  currentDate: SimDate;
  player: PlayerProfile;
  currentTeamId: string;
  benched: boolean;
  teamHistory: TeamStint[];
  tournaments: TournamentRecord[];
  gapEvents: GapEventLog[];
  annualSummaries: AnnualSummaryRecord[];
  recentRatings: number[];
  triggeredEventIds: string[];
  eventLastTriggeredYear: Record<string, number>;
  careerDecisionsCount: number;
  yearsRefusedRetirement: number;
  seasonsOnCurrentTeam: number;
  worldlineFlags: string[];
  pendingDecision: PendingCareerDecision | null;
  activeFinal: FinalMatchSession | null;
  pendingFinalContext: PendingFinalContext | null;
  retirementReason: RetirementReason | null;
  activeLegendStatus: ActiveLegendStatus;
}

export interface CareerStepInput {
  decisionChoiceId?: string;
  tacticalChoiceId?: FinalTacticalOption['id'];
  localHistoryCounts?: Readonly<Record<string, number>>;
  historicalEvents?: readonly HistoricalEraEvent[];
}

export type CareerStepKind =
  | 'decision_required'
  | 'decision_resolved'
  | 'tournament_completed'
  | 'qualifier_failed'
  | 'final_started'
  | 'final_progressed'
  | 'final_completed'
  | 'annual_review'
  | 'career_finished';

export interface CareerStepResult {
  state: CareerState;
  kind: CareerStepKind;
  gapEvents: GapEventLog[];
  tournament?: TournamentRecord;
  annualSummary?: AnnualSummaryRecord;
  resolvedDecision?: {
    id: string;
    kind: PendingCareerDecision['kind'];
    choiceId: string;
  };
}
