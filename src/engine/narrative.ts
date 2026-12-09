import { EVENTS, HIDDEN_TRAIT_THRESHOLDS, HISTORICAL_EVENTS, NARRATIVE_TEMPLATES } from '../data';
import type {
  CareerSealTier,
  CommunityQuote,
  GameEventConfig,
  GapEventLog,
  InterpolationContext,
  MatchNarrativeTone,
  PlayerMatchStats,
  PlayerProfile,
  QuoteSource,
  TournamentRecord,
} from '../types';
import { getTeamById, getTeamSnapshotForYear, getTournamentPlacementLabel } from './matchEngine';
import { type Rng, weightedPick } from './prng';
import { clamp, sumTalentHook } from './ratingEngine';

export const EMOJI_PATTERN = /\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F1E6}-\u{1F1FF}]/u;

export function containsEmoji(text: string): boolean {
  return EMOJI_PATTERN.test(text);
}

/**
 * Safely interpolates {id}, {team}, {opp}, {map}, {teammate}, {rating} with clean fallbacks,
 * guaranteeing zero unreplaced `{...}` tokens in the output.
 */
export function interpolateTemplate(template: string, context: InterpolationContext): string {
  const formattedRating =
    typeof context.rating === 'number'
      ? context.rating.toFixed(2)
      : context.rating && context.rating.trim().length > 0
        ? context.rating.trim()
        : '1.00';

  const lookup: Record<string, string> = {
    id: context.id || '选手',
    team: context.team || '所在战队',
    opp: context.opp || '对手战队',
    map: context.map || '决胜图',
    teammate: context.teammate || '队友',
    rating: formattedRating,
  };

  return template.replace(/\{([^}]+)\}/g, (_match, rawKey: string) => {
    const key = rawKey.trim();
    return lookup[key] ?? '';
  });
}

// ---------------------------------------------------------------------------
// Three-tier Anti-Repeat Cooldown Lock & Cross-Run History Penalty
// ---------------------------------------------------------------------------

export interface EventCooldownState {
  currentYear: number;
  triggeredEventIds: readonly string[];
  eventLastTriggeredYear: Readonly<Record<string, number>>;
}

export function isEventBlockedByCooldown(
  event: Pick<GameEventConfig, 'id' | 'cooldownPolicy' | 'cooldownYears'>,
  state: EventCooldownState,
): boolean {
  if (event.cooldownPolicy === 'ONCE_PER_CAREER') {
    return state.triggeredEventIds.includes(event.id);
  }
  if (event.cooldownPolicy === 'COOLDOWN_YEARS') {
    const lastYear = state.eventLastTriggeredYear[event.id];
    const cooldown = event.cooldownYears ?? 1;
    if (lastYear !== undefined && state.currentYear - lastYear < cooldown) {
      return true;
    }
  }
  return false;
}

/**
 * Computes effective event weight after applying cross-run LOCAL_HISTORY_PENALTY.
 * Returns exact baseWeight when unseen across runs; decays sharply with a positive floor
 * so exhausted pools never fail with zero total weight.
 */
export function computeEventEffectiveWeight(
  event: Pick<GameEventConfig, 'id' | 'trigger'>,
  localHistoryCounts?: Readonly<Record<string, number>>,
): number {
  const baseWeight = Math.max(0.1, event.trigger.baseWeight);
  const historyCount = Math.max(0, localHistoryCounts?.[event.id] ?? 0);
  if (historyCount === 0) {
    return baseWeight;
  }
  const penaltyMultiplier = Math.max(0.05, Math.pow(0.25, historyCount));
  return Math.max(0.01, baseWeight * penaltyMultiplier);
}

/**
 * Selects one event obeying ONCE_PER_CAREER, COOLDOWN_YEARS, and LOCAL_HISTORY_PENALTY.
 * Safely returns null instead of throwing when no candidates remain eligible.
 */
export function selectWeightedNarrativeEvent(
  candidates: readonly GameEventConfig[],
  cooldownState: EventCooldownState,
  localHistoryCounts: Readonly<Record<string, number>> | undefined,
  rng: Rng,
): GameEventConfig | null {
  const eligible = candidates.filter((event) => !isEventBlockedByCooldown(event, cooldownState));
  if (eligible.length === 0) {
    return null;
  }

  return weightedPick(
    eligible.map((event) => ({
      item: event,
      weight: computeEventEffectiveWeight(event, localHistoryCounts),
    })),
    rng,
  );
}

// ---------------------------------------------------------------------------
// Four-Tier Match Narrative & Community Pseudo-Comments
// ---------------------------------------------------------------------------

export function classifyMatchTone(
  stats: Pick<PlayerMatchStats, 'rating' | 'formBranch'>,
  won: boolean,
): MatchNarrativeTone {
  if (won && (stats.formBranch === 'life_game' || stats.rating >= 1.32)) {
    return 'life_game';
  }
  if (stats.formBranch === 'soft_foot' || stats.rating < 0.85) {
    return 'soft_foot';
  }
  if (!won && stats.rating >= 1.12) {
    return 'empty_frag_loss';
  }
  return 'normal_win';
}

function pickFromList<T>(items: readonly T[], rng: Rng): T {
  const idx = clamp(Math.floor(rng() * items.length), 0, items.length - 1);
  return items[idx]!;
}

function buildQuote(source: QuoteSource, template: string, context: InterpolationContext): CommunityQuote {
  return {
    source,
    prefix: source === 'tieba' ? '[贴吧热评]' : '[HLTV 网友]',
    text: interpolateTemplate(template, context),
  };
}

function getAuraTierId(aura: number): 'high' | 'low' | 'neutral' {
  const highTier = HIDDEN_TRAIT_THRESHOLDS.aura.find((t) => t.id === 'aura_star');
  const lowTier = HIDDEN_TRAIT_THRESHOLDS.aura.find((t) => t.id === 'aura_meme');
  if (highTier && aura >= highTier.min) return 'high';
  if (lowTier && aura <= lowTier.max) return 'low';
  return 'neutral';
}

export interface GenerateQuotesParams {
  player: Pick<PlayerProfile, 'age' | 'isIGL' | 'hidden' | 'talentIds'>;
  context: InterpolationContext;
  tone: MatchNarrativeTone;
  won: boolean;
  yearsRefusedRetirement?: number;
  extraTemplates?: readonly string[];
}

/**
 * Generates 1-2 Tieba / HLTV pseudo-comments reflecting aura, IGL status, age pension,
 * and win/loss performance contrast. Strictly zero Emoji.
 */
export function generateCommunityQuotes(params: GenerateQuotesParams, rng: Rng): CommunityQuote[] {
  const { player, context, tone, won, yearsRefusedRetirement = 0, extraTemplates } = params;
  const pools = NARRATIVE_TEMPLATES.communityQuotes;
  const numericRating =
    typeof context.rating === 'number' ? context.rating : Number.parseFloat(context.rating ?? '1');

  let primaryPool: readonly string[];
  if (tone === 'life_game') {
    primaryPool = pools.lifeGame;
  } else if (tone === 'soft_foot') {
    const auraTier = getAuraTierId(player.hidden.aura);
    primaryPool =
      auraTier === 'high'
        ? pools.highAuraSoftFoot
        : auraTier === 'low'
          ? pools.lowAuraSoftFoot
          : pools.neutralSoftFoot;
  } else if (tone === 'empty_frag_loss') {
    primaryPool = pools.emptyFragLoss;
  } else {
    primaryPool = won ? pools.normalWin : pools.normalLoss;
  }

  const primarySource: QuoteSource = rng() < 0.55 ? 'tieba' : 'hltv';
  const primaryTemplate = pickFromList(primaryPool, rng);
  const quotes: CommunityQuote[] = [buildQuote(primarySource, primaryTemplate, context)];

  const isPensionVeteran = player.age >= 32 && yearsRefusedRetirement >= 1;
  const quoteBonus = sumTalentHook(player.talentIds, 'quoteFrequencyBonus');
  const wantSecondQuote =
    isPensionVeteran ||
    tone === 'life_game' ||
    tone === 'soft_foot' ||
    tone === 'empty_frag_loss' ||
    (extraTemplates !== undefined && extraTemplates.length > 0) ||
    rng() < clamp(0.45 + quoteBonus, 0.2, 0.95);

  if (wantSecondQuote) {
    const secondarySource: QuoteSource = primarySource === 'tieba' ? 'hltv' : 'tieba';
    let secondaryTemplate: string | undefined;

    if (isPensionVeteran) {
      secondaryTemplate = pickFromList(pools.pensionGrind, rng);
    } else if (extraTemplates && extraTemplates.length > 0) {
      secondaryTemplate = pickFromList(extraTemplates, rng);
    } else if (player.isIGL) {
      const iglPool = won || numericRating >= 0.95 ? pools.iglPraise : pools.iglBlame;
      secondaryTemplate = pickFromList(iglPool, rng);
    } else {
      const remaining = primaryPool.filter((tpl) => tpl !== primaryTemplate);
      if (remaining.length > 0) {
        secondaryTemplate = pickFromList(remaining, rng);
      }
    }

    if (secondaryTemplate) {
      quotes.push(buildQuote(secondarySource, secondaryTemplate, context));
    }
  }

  return quotes;
}

export interface RenderedTournamentNarrative {
  tone: MatchNarrativeTone;
  title: string;
  body: string;
  quotes: CommunityQuote[];
}

export function generateTournamentNarrative(
  record: TournamentRecord,
  player: PlayerProfile,
  yearsRefusedRetirement: number,
  rng: Rng,
): RenderedTournamentNarrative {
  const team = getTeamById(record.teamId);
  const opp = getTeamById(record.opponentTeamId);
  const teamSnap = getTeamSnapshotForYear(record.teamId, record.year);
  const teammate =
    teamSnap.coreRoster.find((name) => name.toLowerCase() !== player.id.toLowerCase()) ??
    teamSnap.coreRoster[0];
  const map = record.mapRatings[0]?.map ?? '决胜图';

  const context: InterpolationContext = {
    id: player.id,
    team: team.name,
    opp: opp.name,
    map,
    teammate,
    rating: record.playerStats.rating,
  };

  const won = record.placement === '1st';
  const tone = classifyMatchTone(record.playerStats, won);

  const placementText = getTournamentPlacementLabel(record);
  const awardTag = record.wonMvp ? ' / MVP' : record.wonEvp ? ' / EVP' : '';
  const title = `${record.tournamentName} - ${placementText}${awardTag}`;

  let body: string;
  if (record.placement === 'QualifierFailed') {
    body = interpolateTemplate(pickFromList(NARRATIVE_TEMPLATES.qualifierFailed, rng), context);
  } else if (!won && tone === 'normal_win') {
    body = interpolateTemplate(pickFromList(NARRATIVE_TEMPLATES.normalLoss, rng), context);
  } else {
    const template = pickFromList(NARRATIVE_TEMPLATES.matchReports[tone], rng);
    body = interpolateTemplate(template, context);
  }

  const quotes = generateCommunityQuotes(
    {
      player,
      context,
      tone,
      won,
      yearsRefusedRetirement,
    },
    rng,
  );

  return { tone, title, body, quotes };
}

export interface RenderedGapEventNarrative {
  title: string;
  body: string;
  quotes: CommunityQuote[];
}

export function renderGapEventNarrative(
  log: GapEventLog,
  player: PlayerProfile,
  yearsRefusedRetirement: number,
  rng: Rng,
): RenderedGapEventNarrative {
  const event = EVENTS.find((ev) => ev.id === log.eventId);
  const team = getTeamById(log.context.teamId);
  const opp = log.context.oppTeamId ? getTeamById(log.context.oppTeamId) : undefined;

  const context: InterpolationContext = {
    id: player.id,
    team: team.name,
    opp: opp?.name,
    map: log.context.map,
    teammate: log.context.teammate,
    rating: log.context.rating,
  };

  if (log.historical) {
    const prefix = log.historical.mode === 'observer' ? '历史新闻' : '历史事件';
    return {
      title: `${prefix} - ${log.historical.title}`,
      body: interpolateTemplate(log.historical.text, context),
      quotes: [],
    };
  }

  const historicalEvent = HISTORICAL_EVENTS.find((ev) => ev.id === log.eventId);
  if (historicalEvent) {
    const chosen = log.choiceId
      ? historicalEvent.involvedChoices.find((c) => c.id === log.choiceId)
      : undefined;
    const rawText = chosen ? chosen.resultText : historicalEvent.observerNewsText;
    const prefix = chosen ? '历史事件' : '历史新闻';
    return {
      title: `${prefix} - ${historicalEvent.title}`,
      body: interpolateTemplate(rawText, context),
      quotes: [],
    };
  }

  if (!event) {
    return {
      title: '赛场动态',
      body: interpolateTemplate('{id} 随 {team} 备战下一阶段赛程。', context),
      quotes: [],
    };
  }

  const chosen = log.choiceId ? event.choices?.find((c) => c.id === log.choiceId) : undefined;
  const intro = interpolateTemplate(event.textTemplate, context);
  const outcome = chosen ? interpolateTemplate(chosen.outcomeText, context) : '';
  const body = outcome ? `${intro} ${outcome}` : intro;

  const quotes: CommunityQuote[] = [];
  if (event.communityQuotes && event.communityQuotes.length > 0) {
    const first = pickFromList(event.communityQuotes, rng);
    const firstSource: QuoteSource = rng() < 0.5 ? 'tieba' : 'hltv';
    quotes.push(buildQuote(firstSource, first, context));

    if (event.communityQuotes.length > 1 && rng() < 0.45) {
      const others = event.communityQuotes.filter((q) => q !== first);
      if (others.length > 0) {
        quotes.push(
          buildQuote(firstSource === 'tieba' ? 'hltv' : 'tieba', pickFromList(others, rng), context),
        );
      }
    }
  } else if (player.age >= 32 && yearsRefusedRetirement >= 1 && rng() < 0.35) {
    quotes.push(
      buildQuote('tieba', pickFromList(NARRATIVE_TEMPLATES.communityQuotes.pensionGrind, rng), context),
    );
  }

  const categoryTitleMap: Record<GameEventConfig['category'], string> = {
    cs_lore: '赛场名场面',
    esports_meme: '圈内热议',
    regional: '赛区动态',
    internet: '社区出圈',
    career_turn: '生涯抉择',
  };

  return {
    title: categoryTitleMap[event.category],
    body,
    quotes,
  };
}

export function selectCareerEpitaph(
  seal: CareerSealTier,
  context: InterpolationContext,
  rng: Rng,
): CommunityQuote {
  const pool = NARRATIVE_TEMPLATES.epitaphs[seal];
  const template = pickFromList(pool, rng);
  return buildQuote('hltv', template, context);
}
