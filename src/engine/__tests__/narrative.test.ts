import { describe, expect, it } from 'vitest';
import { EVENTS, NARRATIVE_TEMPLATES } from '../../data';
import type { GameEventConfig, PlayerProfile, TournamentRecord } from '../../types';
import {
  classifyMatchTone,
  computeEventEffectiveWeight,
  containsEmoji,
  generateCommunityQuotes,
  generateTournamentNarrative,
  interpolateTemplate,
  isEventBlockedByCooldown,
  renderGapEventNarrative,
  selectWeightedNarrativeEvent,
} from '../narrative';
import { createRng } from '../prng';

function makePlayer(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    id: 'kazePro',
    region: 'APAC',
    countryCode: 'CN',
    tRole: 'AWPer',
    ctRole: 'AWPer',
    isIGL: false,
    age: 22,
    debutYear: 2023,
    attributes: { aim: 84, sense: 78, clutch: 80, utility: 72, comms: 74, mentality: 76 },
    peakAttributes: { aim: 84, sense: 78, clutch: 80, utility: 72, comms: 74, mentality: 76 },
    hidden: {
      potential: 80,
      attitude: 75,
      aura: 50,
      metaFit: 65,
      ...overrides.hidden,
    },
    talentIds: [],
    languageBarrierCleared: true,
    ...overrides,
  };
}

function makeTournamentRecord(overrides: Partial<TournamentRecord> = {}): TournamentRecord {
  return {
    tournamentId: 'iem_cologne_major_2026',
    tournamentName: 'IEM 科隆 Major 2026',
    year: 2026,
    month: 6,
    period: 'mid',
    tier: 'MAJOR',
    lodLevel: 3,
    finalFormat: 'BO5',
    teamId: 'vitality',
    qualifiedViaQualifier: false,
    placement: '1st',
    championId: 'vitality',
    finalists: ['vitality', 'faze'],
    opponentTeamId: 'faze',
    stagesPlayed: [],
    playerStats: {
      kills: 42,
      deaths: 28,
      kpr: 0.82,
      surviving: 42,
      adr: 86.5,
      multiKills: 22.1,
      kast: 76.2,
      roundSwing: 2.8,
      rating: 1.15,
      formTier: 'A',
      formBranch: 'normal',
      ...overrides.playerStats,
    },
    wonMvp: false,
    wonEvp: false,
    mapRatings: [{ map: 'Mirage', rating: 1.15 }],
    ...overrides,
  };
}

describe('narrative: template interpolation and four-tier match tone routing', () => {
  it('interpolates all known placeholders cleanly with zero leftover braces and zero emoji', () => {
    const template =
      '{id} 随 {team} 在 {map} 迎战 {opp}，与 {teammate} 配合轰出 {rating} 评分，忽略未知 {unknown_tag}。';
    const result = interpolateTemplate(template, {
      id: 'donkCN',
      team: 'TYLOO',
      opp: 'FaZe Clan',
      map: 'Inferno',
      teammate: 'JamYoung',
      rating: 1.384,
    });

    expect(result).toContain('donkCN');
    expect(result).toContain('TYLOO');
    expect(result).toContain('Inferno');
    expect(result).toContain('FaZe Clan');
    expect(result).toContain('JamYoung');
    expect(result).toContain('1.38');
    expect(result).not.toMatch(/\{[^}]*\}/);
    expect(containsEmoji(result)).toBe(false);

    // Missing optional fields still interpolate safely with fallbacks
    const fallbackOut = interpolateTemplate('{id} {team} {opp} {map} {teammate} {rating}', {
      id: 'solo',
      team: 'Team Vitality',
    });
    expect(fallbackOut).not.toMatch(/\{[^}]*\}/);
    expect(fallbackOut).toContain('1.00');
  });

  it('routes normal win, Life Game, soft-foot, and empty-frag loss into the exact four narrative tiers', () => {
    expect(classifyMatchTone({ rating: 1.12, formBranch: 'normal' }, true)).toBe('normal_win');
    expect(classifyMatchTone({ rating: 1.54, formBranch: 'life_game' }, true)).toBe('life_game');
    expect(classifyMatchTone({ rating: 1.38, formBranch: 'normal' }, true)).toBe('life_game');
    expect(classifyMatchTone({ rating: 0.62, formBranch: 'soft_foot' }, false)).toBe('soft_foot');
    expect(classifyMatchTone({ rating: 0.78, formBranch: 'normal' }, false)).toBe('soft_foot');
    expect(classifyMatchTone({ rating: 1.24, formBranch: 'normal' }, false)).toBe('empty_frag_loss');

    const player = makePlayer();
    const rng = createRng(501);
    const scenarios: Array<{ record: TournamentRecord; expectedTone: string }> = [
      {
        record: makeTournamentRecord({
          placement: '1st',
          playerStats: {
            ...makeTournamentRecord().playerStats,
            rating: 1.12,
            formBranch: 'normal',
          },
        }),
        expectedTone: 'normal_win',
      },
      {
        record: makeTournamentRecord({
          placement: '1st',
          playerStats: {
            ...makeTournamentRecord().playerStats,
            rating: 1.58,
            formBranch: 'life_game',
            formTier: 'S',
          },
        }),
        expectedTone: 'life_game',
      },
      {
        record: makeTournamentRecord({
          placement: 'GroupStage',
          playerStats: {
            ...makeTournamentRecord().playerStats,
            rating: 0.61,
            formBranch: 'soft_foot',
            formTier: 'C',
          },
        }),
        expectedTone: 'soft_foot',
      },
      {
        record: makeTournamentRecord({
          placement: '2nd',
          playerStats: {
            ...makeTournamentRecord().playerStats,
            rating: 1.27,
            formBranch: 'normal',
            formTier: 'A',
          },
        }),
        expectedTone: 'empty_frag_loss',
      },
    ];

    for (const scenario of scenarios) {
      const rendered = generateTournamentNarrative(scenario.record, player, 0, rng);
      expect(rendered.tone).toBe(scenario.expectedTone);
      expect(rendered.title.length).toBeGreaterThan(0);
      expect(rendered.body.length).toBeGreaterThan(0);
      expect(rendered.body).not.toMatch(/\{[^}]*\}/);
      expect(containsEmoji(rendered.title)).toBe(false);
      expect(containsEmoji(rendered.body)).toBe(false);
      expect(rendered.quotes.length).toBeGreaterThanOrEqual(1);
      expect(rendered.quotes.length).toBeLessThanOrEqual(2);
      for (const quote of rendered.quotes) {
        expect(['[贴吧热评]', '[HLTV 网友]']).toContain(quote.prefix);
        expect(quote.text).not.toMatch(/\{[^}]*\}/);
        expect(containsEmoji(quote.text)).toBe(false);
      }
    }

    // Ordinary non-title exit (normal rating, eliminated) uses loss copy instead of victory copy
    const ordinaryExit = generateTournamentNarrative(
      makeTournamentRecord({
        placement: 'GroupStage',
        playerStats: { ...makeTournamentRecord().playerStats, rating: 0.98, formBranch: 'normal' },
      }),
      player,
      0,
      rng,
    );
    expect(ordinaryExit.body).not.toContain('奠定胜局');
    expect(ordinaryExit.body).not.toContain('顺利压制');
    expect(ordinaryExit.body).not.toMatch(/\{[^}]*\}/);

    // Losing a final or failing a qualifier with a life_game formBranch must route to empty_frag_loss (never victorious life_game)
    expect(classifyMatchTone({ rating: 1.48, formBranch: 'life_game' }, false)).toBe(
      'empty_frag_loss',
    );
    expect(classifyMatchTone({ rating: 1.04, formBranch: 'life_game' }, false)).toBe('normal_win');

    for (const lossPlacement of ['2nd', 'QualifierFailed'] as const) {
      const lossLifeGame = generateTournamentNarrative(
        makeTournamentRecord({
          placement: lossPlacement,
          playerStats: {
            ...makeTournamentRecord().playerStats,
            rating: 1.46,
            formBranch: 'life_game',
            formTier: 'S',
          },
        }),
        player,
        0,
        createRng(912),
      );
      expect(lossLifeGame.tone).toBe('empty_frag_loss');
      expect(lossLifeGame.body).not.toContain('击碎');
      for (const quote of lossLifeGame.quotes) {
        expect(quote.text).not.toContain('把奖杯直接焊在');
        expect(quote.text).not.toContain('躺赢局');
      }
    }
  });
});

describe('narrative: three-tier anti-repeat cooldown locks and safe fallback', () => {
  const onceEvent: GameEventConfig = {
    id: 'test_once',
    category: 'cs_lore',
    cooldownPolicy: 'ONCE_PER_CAREER',
    trigger: { baseWeight: 20 },
    textTemplate: '{id} once event',
  };

  const cooldownEvent: GameEventConfig = {
    id: 'test_cd',
    category: 'esports_meme',
    cooldownPolicy: 'COOLDOWN_YEARS',
    cooldownYears: 3,
    trigger: { baseWeight: 20 },
    textTemplate: '{id} cooldown event',
  };

  const repeatableFresh: GameEventConfig = {
    id: 'test_fresh',
    category: 'internet',
    cooldownPolicy: 'REPEATABLE',
    trigger: { baseWeight: 20 },
    textTemplate: '{id} fresh event',
  };

  const repeatableSeen: GameEventConfig = {
    id: 'test_seen',
    category: 'internet',
    cooldownPolicy: 'REPEATABLE',
    trigger: { baseWeight: 20 },
    textTemplate: '{id} seen event',
  };

  it('blocks ONCE_PER_CAREER permanently and enforces COOLDOWN_YEARS until expiry', () => {
    expect(
      isEventBlockedByCooldown(onceEvent, {
        currentYear: 2024,
        triggeredEventIds: [],
        eventLastTriggeredYear: {},
      }),
    ).toBe(false);

    expect(
      isEventBlockedByCooldown(onceEvent, {
        currentYear: 2027,
        triggeredEventIds: ['test_once'],
        eventLastTriggeredYear: { test_once: 2020 },
      }),
    ).toBe(true);

    // COOLDOWN_YEARS = 3: blocked in 2024, 2025, 2026; recovers in 2027
    expect(
      isEventBlockedByCooldown(cooldownEvent, {
        currentYear: 2025,
        triggeredEventIds: ['test_cd'],
        eventLastTriggeredYear: { test_cd: 2024 },
      }),
    ).toBe(true);
    expect(
      isEventBlockedByCooldown(cooldownEvent, {
        currentYear: 2026,
        triggeredEventIds: ['test_cd'],
        eventLastTriggeredYear: { test_cd: 2024 },
      }),
    ).toBe(true);
    expect(
      isEventBlockedByCooldown(cooldownEvent, {
        currentYear: 2027,
        triggeredEventIds: ['test_cd'],
        eventLastTriggeredYear: { test_cd: 2024 },
      }),
    ).toBe(false);
  });

  it('applies strong LOCAL_HISTORY_PENALTY across runs and falls back safely when pools are exhausted', () => {
    const freshWeight = computeEventEffectiveWeight(repeatableFresh, { test_seen: 3 });
    const seenWeight = computeEventEffectiveWeight(repeatableSeen, { test_seen: 3 });
    expect(seenWeight).toBeLessThan(freshWeight * 0.15);
    expect(seenWeight).toBeGreaterThan(0);

    const rng = createRng(9090);
    let freshPicks = 0;
    let seenPicks = 0;
    for (let i = 0; i < 400; i += 1) {
      const picked = selectWeightedNarrativeEvent(
        [repeatableFresh, repeatableSeen],
        { currentYear: 2025, triggeredEventIds: [], eventLastTriggeredYear: {} },
        { test_seen: 3 },
        rng,
      );
      if (picked?.id === 'test_fresh') freshPicks += 1;
      if (picked?.id === 'test_seen') seenPicks += 1;
    }
    expect(freshPicks).toBeGreaterThan(seenPicks * 8);

    // Exhausted pool (all blocked by ONCE_PER_CAREER / COOLDOWN_YEARS) returns null safely without throwing
    const exhausted = selectWeightedNarrativeEvent(
      [onceEvent, cooldownEvent],
      {
        currentYear: 2025,
        triggeredEventIds: ['test_once', 'test_cd'],
        eventLastTriggeredYear: { test_once: 2024, test_cd: 2024 },
      },
      { test_once: 99, test_cd: 99 },
      rng,
    );
    expect(exhausted).toBeNull();

    // Heavy history penalty on the ONLY remaining repeatable event still picks safely without throwing
    const heavyHistoryFallback = selectWeightedNarrativeEvent(
      [repeatableSeen],
      { currentYear: 2025, triggeredEventIds: [], eventLastTriggeredYear: {} },
      { test_seen: 500 },
      rng,
    );
    expect(heavyHistoryFallback?.id).toBe('test_seen');
  });
});

describe('narrative: aura contrast, veteran pension banter, and gap-event rendering', () => {
  it('generates distinct forgiving vs harsh community quotes for high-aura vs low-aura soft-foot losses', () => {
    const context = {
      id: 'starBoy',
      team: 'Team Vitality',
      opp: 'FaZe Clan',
      map: 'Nuke',
      teammate: 'ZywOo',
      rating: 0.64,
    };

    const highAuraPlayer = makePlayer({
      hidden: { potential: 80, attitude: 75, aura: 92, metaFit: 65 },
    });
    const lowAuraPlayer = makePlayer({
      hidden: { potential: 80, attitude: 75, aura: 12, metaFit: 65 },
    });

    const highAuraTemplates = NARRATIVE_TEMPLATES.communityQuotes.highAuraSoftFoot.map((tpl) =>
      interpolateTemplate(tpl, context),
    );
    const lowAuraTemplates = NARRATIVE_TEMPLATES.communityQuotes.lowAuraSoftFoot.map((tpl) =>
      interpolateTemplate(tpl, context),
    );

    const highQuotes = generateCommunityQuotes(
      { player: highAuraPlayer, context, tone: 'soft_foot', won: false },
      createRng(77),
    );
    const lowQuotes = generateCommunityQuotes(
      { player: lowAuraPlayer, context, tone: 'soft_foot', won: false },
      createRng(77),
    );

    expect(highAuraTemplates).toContain(highQuotes[0]!.text);
    expect(lowAuraTemplates).toContain(lowQuotes[0]!.text);
    expect(highQuotes[0]!.text).not.toBe(lowQuotes[0]!.text);
  });

  it('attaches pension banter for >= 32yo players refusing retirement and renders real EVENTS cleanly', () => {
    const veteran = makePlayer({ age: 35, isIGL: true });
    const context = {
      id: 'oldBoss',
      team: 'Astralis',
      opp: 'G2 Esports',
      map: 'Inferno',
      teammate: 'device',
      rating: 0.96,
    };
    const quotes = generateCommunityQuotes(
      { player: veteran, context, tone: 'normal_win', won: true, yearsRefusedRetirement: 2 },
      createRng(35),
    );
    expect(quotes).toHaveLength(2);
    expect(quotes[1]!.text).toContain('oldBoss');
    expect(containsEmoji(quotes[1]!.text)).toBe(false);

    const sampleEvent = EVENTS.find((ev) => ev.id === 'lore_roster_power_struggle')!;
    const renderedGap = renderGapEventNarrative(
      {
        date: { year: 2025, month: 6, period: 'mid' },
        eventId: sampleEvent.id,
        choiceId: 'push_rebuild',
        effectsApplied: { worldlineFlag: 'roster_coup_triggered' },
        context: {
          teamId: 'liquid',
          oppTeamId: 'faze',
          map: 'Mirage',
          teammate: 'Twistzz',
          rating: 1.09,
        },
      },
      makePlayer(),
      0,
      createRng(88),
    );
    expect(renderedGap.body).not.toMatch(/\{[^}]*\}/);
    expect(containsEmoji(renderedGap.body)).toBe(false);
    expect(renderedGap.quotes.length).toBeGreaterThanOrEqual(1);
  });

  it('uses Swiss elimination labels for 2026 Cologne Major narrative and renders historical event logs cleanly', () => {
    const player = makePlayer();
    const swissExit = generateTournamentNarrative(
      makeTournamentRecord({
        tournamentId: 'iem_cologne_major_2026',
        tournamentName: 'IEM 科隆 Major 2026',
        year: 2026,
        tier: 'MAJOR',
        format: 'swiss',
        placement: 'GroupStage',
        playerStats: { ...makeTournamentRecord().playerStats, rating: 0.96, formBranch: 'normal' },
      }),
      player,
      0,
      createRng(2026),
    );
    expect(swissExit.title).toContain('瑞士轮');
    expect(swissExit.title).not.toContain('小组出局');
    expect(swissExit.title).not.toContain('小组赛出局');
    expect(containsEmoji(swissExit.title)).toBe(false);
    expect(containsEmoji(swissExit.body)).toBe(false);

    const observerRendered = renderGapEventNarrative(
      {
        date: { year: 2020, month: 8, period: 'late' },
        eventId: 'hist_2020_hunden_bug',
        effectsApplied: {},
        context: { teamId: 'astralis', oppTeamId: 'heroic', map: 'Nuke', teammate: 'device', rating: 1.08 },
        historical: {
          mode: 'observer',
          title: '2020 教练视角 Bug 丑闻',
          text: 'ESIC 公布教练观战视角漏洞调查结果，Heroic 教练 HUNDEN 遭到禁赛处罚。',
          scope: 'team_specific',
        },
      },
      player,
      0,
      createRng(2020),
    );
    expect(observerRendered.title).toBe('历史新闻 - 2020 教练视角 Bug 丑闻');
    expect(observerRendered.body).toContain('HUNDEN');
    expect(containsEmoji(observerRendered.body)).toBe(false);

    const involvedRendered = renderGapEventNarrative(
      {
        date: { year: 2020, month: 8, period: 'late' },
        eventId: 'hist_2020_hunden_bug',
        choiceId: 'report_immediately',
        effectsApplied: { mentality: 2 },
        context: { teamId: 'heroic', oppTeamId: 'astralis', map: 'Nuke', teammate: 'cadiaN', rating: 1.1 },
        historical: {
          mode: 'involved',
          title: '2020 教练视角 Bug 丑闻',
          text: '{id} 选择第一时间与 {team} 切割并配合 ESIC 调查，保住个人职业清白。',
          scope: 'team_specific',
        },
      },
      player,
      0,
      createRng(2020),
    );
    expect(involvedRendered.title).toBe('历史事件 - 2020 教练视角 Bug 丑闻');
    expect(involvedRendered.body).toContain('kazePro');
    expect(involvedRendered.body).toContain('HEROIC');
    expect(involvedRendered.body).not.toMatch(/\{[^}]*\}/);
  });
});
