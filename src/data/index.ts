import type {
  AchievementConfig,
  CountryConfig,
  GameEventConfig,
  HiddenTraitsConfig,
  HistoricalEraEvent,
  IGLModifierConfig,
  NarrativeTemplatesData,
  Region,
  RegionConfig,
  RoleConfig,
  RolesData,
  TalentConfig,
  TalentsData,
  TeamConfig,
} from '../types';
import achievementsJson from './achievements.json';
import eventsJson from './events.json';
import historicalEventsJson from './historicalEvents.json';
import narrativeJson from './narrative.json';
import regionsJson from './regions.json';
import rolesJson from './roles.json';
import talentsJson from './talents.json';
import teamsJson from './teams.json';

export const REGIONS: readonly RegionConfig[] = regionsJson as RegionConfig[];

export const COUNTRIES: readonly (CountryConfig & { region: Region })[] = REGIONS.flatMap(
  (region) => region.countries.map((country) => ({ ...country, region: region.id })),
);

export const ROLES_DATA: RolesData = rolesJson as RolesData;
export const T_ROLES: readonly RoleConfig[] = ROLES_DATA.tRoles;
export const CT_ROLES: readonly RoleConfig[] = ROLES_DATA.ctRoles;
export const IGL_MODIFIER: IGLModifierConfig = ROLES_DATA.iglModifier;

export const TALENTS_DATA: TalentsData = talentsJson as unknown as TalentsData;
export const TALENTS: readonly TalentConfig[] = TALENTS_DATA.talents;
export const HIDDEN_TRAIT_THRESHOLDS: HiddenTraitsConfig = TALENTS_DATA.hiddenTraitThresholds;

export const ACHIEVEMENTS: readonly AchievementConfig[] = achievementsJson as AchievementConfig[];
export const TEAMS: readonly TeamConfig[] = teamsJson as TeamConfig[];
export const EVENTS: readonly GameEventConfig[] = eventsJson as unknown as GameEventConfig[];
export const HISTORICAL_EVENTS: readonly HistoricalEraEvent[] =
  historicalEventsJson as HistoricalEraEvent[];
export const NARRATIVE_TEMPLATES: NarrativeTemplatesData = narrativeJson as NarrativeTemplatesData;

export { ERA_END_YEAR, ERA_START_YEAR, ERAS, ERAS_BY_YEAR, getEraByYear } from './eras';
export {
  MAX_ACHIEVEMENTS_PER_RUN,
  MAX_RAW_ACHIEVEMENT_INPUT,
  WORLDLINE_ACHIEVEMENTS,
  WORLDLINE_ACHIEVEMENT_BY_ID,
  WORLDLINE_ACHIEVEMENT_IDS,
  computeMaxWorldlineAchievementsPerRun,
  validateWorldlineAchievementIds,
  type WorldlineValidationFailure,
  type WorldlineValidationResult,
  type WorldlineValidationSuccess,
} from './worldlineAchievements';
