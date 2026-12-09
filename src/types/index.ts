export type InviteRule = 'OPEN' | 'PARTNER' | 'VRS';
export type GameVersion = 'CSGO' | 'CS2';
export type Period = 'early' | 'mid' | 'late';
export type TournamentTier = 'MAJOR' | 'T1' | 'T2';
export type TournamentFormat =
  | 'swiss'
  | 'gsl_groups'
  | 'double_elim'
  | 'single_elim'
  | 'round_robin'
  | 'play_in_gsl';
export type Region = 'EU' | 'CIS' | 'APAC' | 'AM';
export type RegionScope = 'GLOBAL' | Region;
export type TeamTier = 'S' | 'A' | 'B' | 'C';

export interface CountryConfig {
  code: string;
  name: string;
  nameEn: string;
}

export interface RegionConfig {
  id: Region;
  name: string;
  countries: CountryConfig[];
}

export interface TournamentScheduleItem {
  id: string;
  name: string;
  month: number;
  period: Period;
  tier: TournamentTier;
  format?: TournamentFormat;
  lodLevel: 1 | 2 | 3;
  regionScope: RegionScope;
  crossRegionInvite: boolean;
  hasQualifier: boolean;
  finalFormat: 'BO3' | 'BO5';
  stages: string[];
  participants: string[];
  realFinalists: [string, string];
  realWinner: string;
}

export interface EraYearConfig {
  year: number;
  gameVersion: GameVersion;
  inviteRule: InviteRule;
  activeMapPool: string[];
  eraEvents: string[];
  schedule: TournamentScheduleItem[];
}

export interface TeamSnapshot {
  years: [number, number];
  tier: TeamTier;
  basePower: number;
  permaban: string;
  strongMaps: string[];
  coreRoster: string[];
  tags: string[];
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  region: Region;
  countryCode: string;
  isInternational: boolean;
  snapshots: TeamSnapshot[];
}

export type TRole = 'Entry' | 'Trader' | 'Lurker' | 'AWPer' | 'Support';
export type CTRole = 'Anchor' | 'Rotator' | 'AWPer' | 'Support';

export interface PlayerAttributes {
  aim: number;
  sense: number;
  clutch: number;
  utility: number;
  comms: number;
  mentality: number;
}

export type AttributeKey = keyof PlayerAttributes;
export type AttrWeights = PlayerAttributes;

export interface RoleConfig {
  id: TRole | CTRole;
  side: 'T' | 'CT';
  displayName: string;
  attrWeights: AttrWeights;
  ratingBias: number;
  teamImpactWeight: number;
  cs2Penalty: number;
  decayStartAge: number;
}

export interface IGLModifierConfig {
  ratingDebuffRange: [number, number];
  teamCeilingBonusFactor: number;
  finalReadBonusProb: number;
  retirementGraceYears: number;
}

export interface RolesData {
  tRoles: RoleConfig[];
  ctRoles: RoleConfig[];
  iglModifier: IGLModifierConfig;
}

export type TalentRarity = 'N' | 'R' | 'SR' | 'SSR';

export interface TalentConfig {
  id: string;
  name: string;
  rarity: TalentRarity;
  desc: string;
  exclusiveWith: string[];
  hooks: Record<string, number>;
}

export type HiddenTraitKey = 'potential' | 'attitude' | 'aura' | 'metaFit';

export interface HiddenAttributes {
  potential: number;
  attitude: number;
  aura: number;
  metaFit: number | null;
}

export interface HiddenTraitTier {
  id: string;
  label: string;
  min: number;
  max: number;
  isRare?: boolean;
}

export type HiddenTraitsConfig = Record<HiddenTraitKey, HiddenTraitTier[]>;

export interface TalentsData {
  talents: TalentConfig[];
  hiddenTraitThresholds: HiddenTraitsConfig;
}

export type EventCategory = 'cs_lore' | 'esports_meme' | 'regional' | 'internet' | 'career_turn';
export type CooldownPolicy = 'ONCE_PER_CAREER' | 'COOLDOWN_YEARS' | 'REPEATABLE';

export interface EventChoice {
  id: string;
  label: string;
  autoWeight: number;
  effects: Record<string, number | boolean | string>;
  outcomeText: string;
}

export interface EventTrigger {
  minYear?: number;
  maxYear?: number;
  minAge?: number;
  maxAge?: number;
  regions?: Region[];
  countries?: string[];
  tRoles?: TRole[];
  ctRoles?: CTRole[];
  isIGL?: boolean;
  teamTiers?: TeamTier[];
  minRating?: number;
  maxRating?: number;
  baseWeight: number;
}

export interface GameEventConfig {
  id: string;
  category: EventCategory;
  source?: string;
  cooldownPolicy: CooldownPolicy;
  cooldownYears?: number;
  trigger: EventTrigger;
  textTemplate: string;
  choices?: EventChoice[];
  effects?: Record<string, number | boolean | string>;
  communityQuotes?: string[];
}

export type AchievementScope = 'local' | 'worldline';

export interface AchievementConfig {
  id: string;
  name: string;
  desc: string;
  scope: AchievementScope;
  exclusiveGroup?: string;
}

export type HistoricalEventScope = 'era_global' | 'team_specific';

export interface HistoricalEventChoice {
  id: string;
  label: string;
  autoWeight: number;
  resultText: string;
  effects: Record<string, number | boolean | string>;
}

export interface HistoricalEraEvent {
  id: string;
  year: number;
  month: number;
  period: Period;
  scope: HistoricalEventScope;
  targetTeamIds?: string[];
  title: string;
  involvedPrompt: string;
  involvedChoices: HistoricalEventChoice[];
  observerNewsText: string;
  sourceUrl?: string;
}

export * from './engine';
export * from './narrative';
