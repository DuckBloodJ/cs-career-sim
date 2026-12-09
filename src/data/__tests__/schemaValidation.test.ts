import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  COUNTRIES,
  CT_ROLES,
  EVENTS,
  HIDDEN_TRAIT_THRESHOLDS,
  HISTORICAL_EVENTS,
  IGL_MODIFIER,
  NARRATIVE_TEMPLATES,
  REGIONS,
  ROLES_DATA,
  TALENTS,
  TALENTS_DATA,
  TEAMS,
  T_ROLES,
} from '../index';
import type {
  AttributeKey,
  HiddenTraitKey,
  HistoricalEraEvent,
  Region,
  TournamentFormat,
} from '../../types';

const EMOJI_PATTERN = /\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F1E6}-\u{1F1FF}]/u;
const ALLOWED_PLACEHOLDERS = new Set(['id', 'team', 'opp', 'map', 'teammate', 'rating']);
const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'aim',
  'sense',
  'clutch',
  'utility',
  'comms',
  'mentality',
];

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, out);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) {
      collectStrings(entry, out);
    }
  }
  return out;
}

function assertUniqueIds(ids: readonly string[], label: string): void {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }
  expect(duplicates, `Duplicate IDs in ${label}`).toEqual([]);
}

describe('L2 global uniqueness and zero-emoji guardrails', () => {
  it('enforces unique IDs within every static table and across entity catalogs', () => {
    assertUniqueIds(REGIONS.map((r) => r.id), 'regions');
    assertUniqueIds(COUNTRIES.map((c) => c.code), 'countries');
    assertUniqueIds(T_ROLES.map((r) => r.id), 'tRoles');
    assertUniqueIds(CT_ROLES.map((r) => r.id), 'ctRoles');
    assertUniqueIds(
      [...T_ROLES, ...CT_ROLES].map((r) => `${r.side}:${r.id}`),
      'roles(side:id)',
    );
    assertUniqueIds(TALENTS.map((t) => t.id), 'talents');
    assertUniqueIds(
      Object.values(HIDDEN_TRAIT_THRESHOLDS).flatMap((tiers) => tiers.map((t) => t.id)),
      'hiddenTraitThresholds',
    );
    assertUniqueIds(ACHIEVEMENTS.map((a) => a.id), 'achievements');
    assertUniqueIds(TEAMS.map((t) => t.id), 'teams');
    assertUniqueIds(EVENTS.map((e) => e.id), 'events');
    assertUniqueIds(HISTORICAL_EVENTS.map((e) => e.id), 'historicalEvents');

    for (const event of EVENTS) {
      if (event.choices) {
        assertUniqueIds(
          event.choices.map((c) => c.id),
          `event:${event.id}.choices`,
        );
      }
    }

    for (const histEvent of HISTORICAL_EVENTS) {
      assertUniqueIds(
        histEvent.involvedChoices.map((c) => c.id),
        `historicalEvent:${histEvent.id}.involvedChoices`,
      );
    }

    assertUniqueIds(
      [
        ...TALENTS.map((t) => t.id),
        ...ACHIEVEMENTS.map((a) => a.id),
        ...TEAMS.map((t) => t.id),
        ...EVENTS.map((e) => e.id),
        ...HISTORICAL_EVENTS.map((e) => e.id),
      ],
      'global entity catalogs',
    );
  });

  it('contains zero Unicode Emoji across every string in all L2 config tables', () => {
    const allStrings = collectStrings({
      regions: REGIONS,
      roles: ROLES_DATA,
      talents: TALENTS_DATA,
      achievements: ACHIEVEMENTS,
      teams: TEAMS,
      events: EVENTS,
      historicalEvents: HISTORICAL_EVENTS,
      narrative: NARRATIVE_TEMPLATES,
    });

    const offending = allStrings.filter((text) => EMOJI_PATTERN.test(text));
    expect(offending).toEqual([]);
  });
});

describe('regions.json validation', () => {
  const EXPECTED_COUNTRIES_BY_REGION: Record<Region, readonly string[]> = {
    EU: [
      'DK', 'SE', 'FR', 'PL', 'DE', 'FI', 'NO', 'CZ', 'SK', 'TR',
      'IL', 'NL', 'BA', 'RS', 'BG', 'RO', 'GB', 'EE', 'LV', 'UA',
    ],
    CIS: ['RU', 'KZ', 'BY'],
    APAC: ['CN', 'MN', 'AU', 'NZ', 'ID', 'IN'],
    AM: ['US', 'CA', 'BR', 'AR', 'CL', 'UY'],
  };

  it('matches the exact 4 community regions and 35 curated 2-letter ISO codes', () => {
    expect(REGIONS.map((r) => r.id)).toEqual(['EU', 'CIS', 'APAC', 'AM']);
    expect(COUNTRIES).toHaveLength(35);

    for (const region of REGIONS) {
      const codes = region.countries.map((c) => c.code);
      expect(codes).toEqual(EXPECTED_COUNTRIES_BY_REGION[region.id]);
      for (const country of region.countries) {
        expect(country.code).toMatch(/^[A-Z]{2}$/);
        expect(country.name.length).toBeGreaterThan(0);
        expect(country.nameEn.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('roles.json validation', () => {
  it('defines all 5 T-Side roles, 4 CT-Side roles, valid weights summing to 1.0, and valid IGL bounds', () => {
    expect(T_ROLES.map((r) => r.id)).toEqual(['Entry', 'Trader', 'Lurker', 'AWPer', 'Support']);
    expect(CT_ROLES.map((r) => r.id)).toEqual(['Anchor', 'Rotator', 'AWPer', 'Support']);

    for (const role of [...T_ROLES, ...CT_ROLES]) {
      expect(role.displayName.length).toBeGreaterThan(0);
      expect(Object.keys(role.attrWeights).sort()).toEqual([...ATTRIBUTE_KEYS].sort());

      const sum = ATTRIBUTE_KEYS.reduce((acc, key) => {
        const w = role.attrWeights[key];
        expect(w).toBeGreaterThan(0);
        expect(w).toBeLessThan(1);
        return acc + w;
      }, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-6);

      expect(role.ratingBias).toBeGreaterThan(0.8);
      expect(role.ratingBias).toBeLessThan(1.2);
      expect(role.teamImpactWeight).toBeGreaterThan(0.8);
      expect(role.teamImpactWeight).toBeLessThan(1.2);
      expect(role.cs2Penalty).toBeGreaterThanOrEqual(0);
      expect(role.cs2Penalty).toBeLessThanOrEqual(0.2);
      expect(role.decayStartAge).toBeGreaterThanOrEqual(24);
      expect(role.decayStartAge).toBeLessThanOrEqual(34);
    }

    for (const role of T_ROLES) expect(role.side).toBe('T');
    for (const role of CT_ROLES) expect(role.side).toBe('CT');

    const [minDebuff, maxDebuff] = IGL_MODIFIER.ratingDebuffRange;
    expect(minDebuff).toBeLessThan(maxDebuff);
    expect(minDebuff).toBeGreaterThanOrEqual(-0.2);
    expect(maxDebuff).toBeLessThan(0);
    expect(IGL_MODIFIER.teamCeilingBonusFactor).toBeGreaterThan(0);
    expect(IGL_MODIFIER.finalReadBonusProb).toBeGreaterThan(0);
    expect(IGL_MODIFIER.finalReadBonusProb).toBeLessThan(1);
    expect(IGL_MODIFIER.retirementGraceYears).toBeGreaterThanOrEqual(1);
  });
});

describe('talents.json validation', () => {
  it('covers all 4 rarities with valid, symmetric exclusiveWith references', () => {
    const validRarities = new Set(['N', 'R', 'SR', 'SSR']);
    const byId = new Map(TALENTS.map((t) => [t.id, t]));
    const seenRarities = new Set<string>();

    for (const talent of TALENTS) {
      expect(validRarities.has(talent.rarity)).toBe(true);
      seenRarities.add(talent.rarity);
      expect(talent.name.length).toBeGreaterThan(0);
      expect(talent.desc.length).toBeGreaterThan(0);

      for (const value of Object.values(talent.hooks)) {
        expect(Number.isFinite(value)).toBe(true);
      }

      for (const excludedId of talent.exclusiveWith) {
        expect(excludedId).not.toBe(talent.id);
        const partner = byId.get(excludedId);
        expect(partner, `Missing exclusiveWith target ${excludedId} on ${talent.id}`).toBeDefined();
        expect(
          partner?.exclusiveWith,
          `Asymmetric exclusiveWith between ${talent.id} and ${excludedId}`,
        ).toContain(talent.id);
      }
    }

    expect(seenRarities).toEqual(validRarities);
  });

  it('partitions [0, 100] contiguously for all 4 hidden traits', () => {
    const keys: readonly HiddenTraitKey[] = ['potential', 'attitude', 'aura', 'metaFit'];
    expect(Object.keys(HIDDEN_TRAIT_THRESHOLDS).sort()).toEqual([...keys].sort());

    for (const key of keys) {
      const tiers = [...HIDDEN_TRAIT_THRESHOLDS[key]].sort((a, b) => a.min - b.min);
      expect(tiers.length).toBeGreaterThanOrEqual(3);
      expect(tiers[0]?.min).toBe(0);
      expect(tiers[tiers.length - 1]?.max).toBe(100);

      for (let i = 0; i < tiers.length; i += 1) {
        const curr = tiers[i]!;
        expect(curr.min).toBeLessThanOrEqual(curr.max);
        expect(curr.label.length).toBeGreaterThan(0);
        if (i > 0) {
          const prev = tiers[i - 1]!;
          expect(curr.min).toBe(prev.max + 1);
        }
      }
    }
  });
});

describe('achievements.json validation', () => {
  it('validates scopes, canonical worldline IDs, and self-consistent exclusiveGroups', () => {
    const scopes = new Set(ACHIEVEMENTS.map((a) => a.scope));
    expect(scopes).toEqual(new Set(['local', 'worldline']));

    const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
    expect(ids.has('fix_niko_cologne_2026')).toBe(true);
    expect(ids.has('bench_twistzz_no_mountain')).toBe(true);
    expect(ids.has('cncs_major_champion')).toBe(true);

    const groupCounts = new Map<string, number>();
    for (const ach of ACHIEVEMENTS) {
      expect(['local', 'worldline']).toContain(ach.scope);
      expect(ach.name.length).toBeGreaterThan(0);
      expect(ach.desc.length).toBeGreaterThan(0);
      if (ach.exclusiveGroup !== undefined) {
        expect(ach.exclusiveGroup.length).toBeGreaterThan(0);
        groupCounts.set(ach.exclusiveGroup, (groupCounts.get(ach.exclusiveGroup) ?? 0) + 1);
      }
    }

    for (const [group, count] of groupCounts.entries()) {
      expect(count, `exclusiveGroup "${group}" needs at least 2 achievements`).toBeGreaterThanOrEqual(
        2,
      );
    }
  });
});

describe('teams.json validation', () => {
  it('covers all 4 regions and tiers with valid snapshot year ranges, basePower, and maps', () => {
    const validRegions = new Set(['EU', 'CIS', 'APAC', 'AM']);
    const validTiers = new Set(['S', 'A', 'B', 'C']);
    const seenRegions = new Set<string>();
    const seenTiers = new Set<string>();

    for (const team of TEAMS) {
      expect(validRegions.has(team.region)).toBe(true);
      seenRegions.add(team.region);
      expect(team.shortName.length).toBeGreaterThanOrEqual(2);
      expect(team.shortName.length).toBeLessThanOrEqual(4);
      expect(team.countryCode).toMatch(/^[A-Z]{2}$/);
      expect(team.snapshots.length).toBeGreaterThan(0);

      for (const snap of team.snapshots) {
        expect(validTiers.has(snap.tier)).toBe(true);
        seenTiers.add(snap.tier);
        expect(snap.years).toHaveLength(2);
        expect(Number.isInteger(snap.years[0])).toBe(true);
        expect(Number.isInteger(snap.years[1])).toBe(true);
        expect(snap.years[0]).toBeLessThanOrEqual(snap.years[1]);
        expect(snap.basePower).toBeGreaterThanOrEqual(0);
        expect(snap.basePower).toBeLessThanOrEqual(100);
        expect(snap.permaban.length).toBeGreaterThan(0);
        expect(snap.strongMaps.length).toBeGreaterThan(0);
        expect(snap.strongMaps).not.toContain(snap.permaban);
        expect(snap.coreRoster).toHaveLength(5);
        expect(new Set(snap.coreRoster).size).toBe(5);
      }
    }

    expect(seenRegions).toEqual(validRegions);
    expect(seenTiers).toEqual(validTiers);
  });
});

describe('events.json validation', () => {
  it('restricts interpolation placeholders, enforces cooldown rules, and matches meme category distribution', () => {
    const validCategories = new Set([
      'cs_lore',
      'esports_meme',
      'regional',
      'internet',
      'career_turn',
    ]);
    const validPolicies = new Set(['ONCE_PER_CAREER', 'COOLDOWN_YEARS', 'REPEATABLE']);
    const validRegions = new Set(['EU', 'CIS', 'APAC', 'AM']);
    const validCountries = new Set(COUNTRIES.map((c) => c.code));
    const validTRoles = new Set(T_ROLES.map((r) => r.id));
    const validCTRoles = new Set(CT_ROLES.map((r) => r.id));
    const validTiers = new Set(['S', 'A', 'B', 'C']);
    const categoryCounts: Record<string, number> = {};

    const assertValidEffects = (effects: Record<string, unknown> | undefined) => {
      if (!effects) return;
      for (const val of Object.values(effects)) {
        const isValid =
          (typeof val === 'number' && Number.isFinite(val)) ||
          typeof val === 'boolean' ||
          (typeof val === 'string' && val.length > 0);
        expect(isValid).toBe(true);
      }
    };

    for (const event of EVENTS) {
      expect(validCategories.has(event.category)).toBe(true);
      expect(validPolicies.has(event.cooldownPolicy)).toBe(true);
      categoryCounts[event.category] = (categoryCounts[event.category] ?? 0) + 1;

      if (event.cooldownPolicy === 'COOLDOWN_YEARS') {
        expect(Number.isInteger(event.cooldownYears)).toBe(true);
        expect(event.cooldownYears).toBeGreaterThan(0);
      } else {
        expect(event.cooldownYears).toBeUndefined();
      }

      expect(event.trigger.baseWeight).toBeGreaterThan(0);
      for (const r of event.trigger.regions ?? []) expect(validRegions.has(r)).toBe(true);
      for (const c of event.trigger.countries ?? []) expect(validCountries.has(c)).toBe(true);
      for (const r of event.trigger.tRoles ?? []) expect(validTRoles.has(r)).toBe(true);
      for (const r of event.trigger.ctRoles ?? []) expect(validCTRoles.has(r)).toBe(true);
      for (const t of event.trigger.teamTiers ?? []) expect(validTiers.has(t)).toBe(true);
      assertValidEffects(event.effects);

      const templateStrings = [
        event.textTemplate,
        ...(event.communityQuotes ?? []),
        ...(event.choices?.flatMap((c) => [c.label, c.outcomeText]) ?? []),
      ];

      for (const text of templateStrings) {
        const matches = text.matchAll(/\{([^}]+)\}/g);
        for (const match of matches) {
          const token = match[1]!;
          expect(
            ALLOWED_PLACEHOLDERS.has(token),
            `Disallowed placeholder "{${token}}" in event "${event.id}"`,
          ).toBe(true);
        }
      }

      if (event.choices) {
        expect(event.choices.length).toBeGreaterThanOrEqual(2);
        for (const choice of event.choices) {
          expect(choice.autoWeight).toBeGreaterThan(0);
          expect(choice.label.length).toBeGreaterThan(0);
          expect(choice.outcomeText.length).toBeGreaterThan(0);
          assertValidEffects(choice.effects);
        }
      }
    }

    const memeTotal =
      (categoryCounts.cs_lore ?? 0) +
      (categoryCounts.esports_meme ?? 0) +
      (categoryCounts.regional ?? 0) +
      (categoryCounts.internet ?? 0);
    expect(memeTotal).toBeGreaterThan(0);
    expect((categoryCounts.cs_lore ?? 0) / memeTotal).toBeCloseTo(0.45, 2);
    expect((categoryCounts.esports_meme ?? 0) / memeTotal).toBeCloseTo(0.25, 2);
    expect((categoryCounts.regional ?? 0) / memeTotal).toBeCloseTo(0.2, 2);
    expect((categoryCounts.internet ?? 0) / memeTotal).toBeCloseTo(0.1, 2);
    expect(categoryCounts.career_turn ?? 0).toBeGreaterThanOrEqual(4);

    // Validate all narrative.json templates only use whitelisted placeholders
    for (const text of collectStrings(NARRATIVE_TEMPLATES)) {
      const matches = text.matchAll(/\{([^}]+)\}/g);
      for (const match of matches) {
        const token = match[1]!;
        expect(
          ALLOWED_PLACEHOLDERS.has(token),
          `Disallowed placeholder "{${token}}" in narrative.json`,
        ).toBe(true);
      }
    }
  });
});

describe('historicalEvents.json & V2 Stage 0 contract validation', () => {
  it('validates HistoricalEraEvent entries and TournamentFormat union contract', () => {
    const supportedFormats: readonly TournamentFormat[] = [
      'swiss',
      'gsl_groups',
      'double_elim',
      'single_elim',
      'round_robin',
      'play_in_gsl',
    ];
    expect(supportedFormats).toHaveLength(6);
    expect(Array.isArray(HISTORICAL_EVENTS)).toBe(true);

    const validPeriods = new Set(['early', 'mid', 'late']);
    const validScopes = new Set(['era_global', 'team_specific']);
    const validTeamIds = new Set(TEAMS.map((t) => t.id));

    for (const entry of HISTORICAL_EVENTS as readonly HistoricalEraEvent[]) {
      expect(entry.id.length).toBeGreaterThan(0);
      expect(Number.isInteger(entry.year)).toBe(true);
      expect(entry.year).toBeGreaterThanOrEqual(2014);
      expect(entry.year).toBeLessThanOrEqual(2027);
      expect(Number.isInteger(entry.month)).toBe(true);
      expect(entry.month).toBeGreaterThanOrEqual(1);
      expect(entry.month).toBeLessThanOrEqual(12);
      expect(validPeriods.has(entry.period)).toBe(true);
      expect(validScopes.has(entry.scope)).toBe(true);
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.involvedPrompt.length).toBeGreaterThan(0);
      expect(entry.observerNewsText.length).toBeGreaterThan(0);

      if (entry.scope === 'team_specific') {
        expect(entry.targetTeamIds && entry.targetTeamIds.length > 0).toBe(true);
        for (const teamId of entry.targetTeamIds ?? []) {
          expect(validTeamIds.has(teamId), `Unknown targetTeamId "${teamId}" on ${entry.id}`).toBe(
            true,
          );
        }
      }

      expect(entry.involvedChoices.length).toBeGreaterThanOrEqual(2);
      for (const choice of entry.involvedChoices) {
        expect(choice.id.length).toBeGreaterThan(0);
        expect(choice.label.length).toBeGreaterThan(0);
        expect(choice.resultText.length).toBeGreaterThan(0);
        expect(choice.autoWeight).toBeGreaterThan(0);
        for (const val of Object.values(choice.effects)) {
          const isValid =
            (typeof val === 'number' && Number.isFinite(val)) ||
            typeof val === 'boolean' ||
            (typeof val === 'string' && val.length > 0);
          expect(isValid).toBe(true);
        }
      }

      if (entry.sourceUrl !== undefined) {
        expect(entry.sourceUrl).toMatch(/^https?:\/\//);
      }
    }
  });
});
