import type {
  ActiveLegendStatus,
  CTRole,
  GameVersion,
  Region,
  RetirementReason,
  SimDate,
  TRole,
  TournamentPlacement,
} from './index';

export type MatchNarrativeTone = 'normal_win' | 'life_game' | 'soft_foot' | 'empty_frag_loss';

export type QuoteSource = 'tieba' | 'hltv';

export interface CommunityQuote {
  source: QuoteSource;
  prefix: '[贴吧热评]' | '[HLTV 网友]';
  text: string;
}

export interface InterpolationContext {
  id: string;
  team: string;
  opp?: string;
  map?: string;
  teammate?: string;
  rating?: number | string;
}

export type CareerSealTier =
  | 'GOAT'
  | 'HALL OF FAME'
  | 'TOP TIER LEGEND'
  | 'STAR PRO'
  | 'JOURNEYMAN'
  | 'BENCH WARMER';

export interface NarrativeTemplatesData {
  matchReports: Record<MatchNarrativeTone, string[]>;
  normalLoss: string[];
  qualifierFailed: string[];
  communityQuotes: {
    lifeGame: string[];
    highAuraSoftFoot: string[];
    lowAuraSoftFoot: string[];
    neutralSoftFoot: string[];
    emptyFragLoss: string[];
    normalWin: string[];
    normalLoss: string[];
    iglPraise: string[];
    iglBlame: string[];
    pensionGrind: string[];
  };
  epitaphs: Record<CareerSealTier, string[]>;
}

export type PersonalStatKey =
  | 'kpr'
  | 'surviving'
  | 'adr'
  | 'multiKills'
  | 'kast'
  | 'roundSwing'
  | 'rating';

export interface HltvPersonalStatBar {
  key: PersonalStatKey;
  label: string;
  value: number;
  average: number;
  formattedValue: string;
  min: number;
  max: number;
  highlight?: boolean;
}

export interface HltvNotableStat {
  label: string;
  rankLabel: string;
}

export interface HltvTeamAchievements {
  first: string[];
  second: string[];
  third: string[];
}

export interface HltvTop20PosterData {
  year: number;
  rank: number;
  annualScore: number;
  gameVersion: GameVersion;
  playerId: string;
  realName?: string;
  countryCode: string;
  age: number;
  teamId: string;
  teamName: string;
  teamShortName: string;
  mvpAwards: string[];
  evpAwards: string[];
  notableTeamAchievements: HltvTeamAchievements;
  personalStats: HltvPersonalStatBar[];
  notableStats: HltvNotableStat[];
}

export interface HltvAnnualResult {
  year: number;
  gameVersion: GameVersion;
  annualScore: number;
  expectedRank: number | null;
  rank: number | null;
  poster: HltvTop20PosterData | null;
}

export interface CareerSummaryData {
  seal: CareerSealTier;
  honorScore: number;
  epitaph: CommunityQuote;
  careerAvgRating: number;
  totalTournaments: number;
  t1Titles: number;
  majorTitles: number;
  mvpCount: number;
  evpCount: number;
  bestHltvRank: number | null;
  hltvTop20Appearances: number;
  hltvResults: HltvAnnualResult[];
  unlockedAchievementIds: string[];
  unlockedWorldlineIds: string[];
  unlockedLocalIds: string[];
}

export type ActiveView = 'welcome' | 'setup' | 'career' | 'final' | 'summary';

export type CareerLogSeverity = 't2' | 't1' | 'major' | 'negative' | 'event' | 'annual';

export interface CareerLogEntry {
  id: string;
  year: number;
  date: SimDate;
  kind:
    | 'tournament'
    | 'qualifier_failed'
    | 'gap_event'
    | 'annual_review'
    | 'hltv_top20'
    | 'career_end';
  severity: CareerLogSeverity;
  title: string;
  body: string;
  rating?: number;
  placement?: TournamentPlacement;
  tournamentId?: string;
  eventId?: string;
  quotes: CommunityQuote[];
}

export interface HallOfFameEntry {
  id: string;
  playerId: string;
  realName?: string;
  countryCode: string;
  region: Region;
  tRole: TRole;
  ctRole: CTRole;
  isIGL: boolean;
  debutYear: number;
  endYear: number;
  finalAge: number;
  seal: CareerSealTier;
  honorScore: number;
  careerAvgRating: number;
  majorTitles: number;
  t1Titles: number;
  mvpCount: number;
  bestHltvRank: number | null;
  lastTeamId: string;
  lastTeamName: string;
  retirementReason: RetirementReason | null;
  activeLegendStatus: ActiveLegendStatus;
  createdAt: string;
}

export interface LocalMetaSnapshot {
  version: number;
  hallOfFame: HallOfFameEntry[];
  unlockedAchievementIds: string[];
  eventHistoryCounts: Record<string, number>;
}
