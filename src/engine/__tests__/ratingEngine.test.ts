import { describe, expect, it } from 'vitest';
import { createRng } from '../prng';
import {
  RATING_MAX,
  RATING_MIN,
  applyAnnualAgeProgression,
  calculateBasePower,
  calculateCs2MetaMultiplier,
  calculateIglCommsBonus,
  calculateIglRatingDebuff,
  calculateLanguageMultiplier,
  calculatePlayerRating,
  calculateRatingBias,
  derivePlayerMatchStats,
  getCTRoleConfig,
  getTRoleConfig,
  rollCs2MetaFit,
  sampleFormMultiplier,
} from '../ratingEngine';
import { calculateTeamPower } from '../matchEngine';
import type { PlayerAttributes, PlayerProfile } from '../../types';

function makePlayer(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  const attributes: PlayerAttributes = {
    aim: 80,
    sense: 78,
    clutch: 76,
    utility: 72,
    comms: 75,
    mentality: 78,
    ...overrides.attributes,
  };
  return {
    id: 'tester',
    region: 'EU',
    countryCode: 'DK',
    tRole: 'Trader',
    ctRole: 'Rotator',
    isIGL: false,
    age: 21,
    debutYear: 2022,
    attributes,
    peakAttributes: { ...attributes },
    hidden: {
      potential: 80,
      attitude: 75,
      aura: 65,
      metaFit: 60,
      ...overrides.hidden,
    },
    talentIds: [],
    languageBarrierCleared: false,
    ...overrides,
  };
}

describe('ratingEngine: dual-side weights, role bias, and IGL trade-off', () => {
  it('computes P_base as exact 50/50 combination of T-side and CT-side attribute weights', () => {
    const player = makePlayer({
      tRole: 'Entry',
      ctRole: 'Anchor',
      attributes: { aim: 90, sense: 70, clutch: 65, utility: 60, comms: 55, mentality: 80 },
    });

    const tRole = getTRoleConfig('Entry');
    const ctRole = getCTRoleConfig('Anchor');
    const keys = ['aim', 'sense', 'clutch', 'utility', 'comms', 'mentality'] as const;
    const expectedT = keys.reduce((s, k) => s + player.attributes[k] * tRole.attrWeights[k], 0);
    const expectedCT = keys.reduce((s, k) => s + player.attributes[k] * ctRole.attrWeights[k], 0);

    expect(calculateBasePower(player)).toBeCloseTo(0.5 * expectedT + 0.5 * expectedCT, 6);
  });

  it('gives AWPer a higher ratingBias and baseline Rating than Support for identical attributes', () => {
    const uniformAttrs: PlayerAttributes = {
      aim: 75,
      sense: 75,
      clutch: 75,
      utility: 75,
      comms: 75,
      mentality: 75,
    };
    const awper = makePlayer({ tRole: 'AWPer', ctRole: 'AWPer', attributes: uniformAttrs });
    const support = makePlayer({ tRole: 'Support', ctRole: 'Support', attributes: uniformAttrs });

    expect(calculateRatingBias(awper)).toBeGreaterThan(calculateRatingBias(support));

    const neutralForm = { multiplier: 1, branch: 'normal' as const, tier: 'B' as const };
    const awpRating = calculatePlayerRating(awper, neutralForm, { gameVersion: 'CSGO' });
    const supRating = calculatePlayerRating(support, neutralForm, { gameVersion: 'CSGO' });
    expect(awpRating).toBeGreaterThan(supRating);
  });

  it('reduces personal rating via [-0.15, -0.10] debuff while strictly raising team power when isIGL is enabled', () => {
    const baseAttrs: PlayerAttributes = {
      aim: 78,
      sense: 88,
      clutch: 76,
      utility: 80,
      comms: 86,
      mentality: 84,
    };
    const nonIgl = makePlayer({ isIGL: false, attributes: baseAttrs });
    const igl = makePlayer({ isIGL: true, attributes: baseAttrs });

    const debuff = calculateIglRatingDebuff(baseAttrs);
    expect(debuff).toBeGreaterThanOrEqual(-0.15);
    expect(debuff).toBeLessThanOrEqual(-0.1);

    const neutralForm = { multiplier: 1, branch: 'normal' as const, tier: 'B' as const };
    const ratingNonIgl = calculatePlayerRating(nonIgl, neutralForm, { gameVersion: 'CS2' });
    const ratingIgl = calculatePlayerRating(igl, neutralForm, { gameVersion: 'CS2' });
    expect(ratingIgl).toBeLessThan(ratingNonIgl);

    const teamBasePower = 84;
    const bonusNonIgl = calculateIglCommsBonus(nonIgl, teamBasePower);
    const bonusIgl = calculateIglCommsBonus(igl, teamBasePower);
    expect(bonusIgl).toBeGreaterThan(bonusNonIgl);

    const powerNonIgl = calculateTeamPower(teamBasePower, calculateBasePower(nonIgl), 1, bonusNonIgl);
    const powerIgl = calculateTeamPower(teamBasePower, calculateBasePower(igl), 1, bonusIgl);
    expect(powerIgl).toBeGreaterThan(powerNonIgl);
  });
});

describe('ratingEngine: heavy-tail Monte Carlo (N = 10,000)', () => {
  it('enforces >= 2% soft-foot floor even for a 100-mentality superstar and bounds all ratings in [0.42, 1.85]', () => {
    const star = makePlayer({
      tRole: 'AWPer',
      ctRole: 'AWPer',
      attributes: { aim: 96, sense: 92, clutch: 94, utility: 85, comms: 88, mentality: 100 },
      talentIds: [],
    });

    const rng = createRng(202604);
    const N = 10_000;
    let softFootCount = 0;
    let lifeGameCount = 0;
    let normalCount = 0;

    for (let i = 0; i < N; i += 1) {
      const form = sampleFormMultiplier(star, rng);
      const rating = calculatePlayerRating(star, form, { gameVersion: 'CS2' });

      expect(rating).toBeGreaterThanOrEqual(RATING_MIN);
      expect(rating).toBeLessThanOrEqual(RATING_MAX);

      if (form.branch === 'soft_foot') {
        softFootCount += 1;
        expect(form.multiplier).toBeGreaterThanOrEqual(0.55);
        expect(form.multiplier).toBeLessThanOrEqual(0.78);
      } else if (form.branch === 'life_game') {
        lifeGameCount += 1;
        expect(form.multiplier).toBeGreaterThanOrEqual(1.25);
        expect(form.multiplier).toBeLessThanOrEqual(1.48);
      } else {
        normalCount += 1;
        expect(form.multiplier).toBeGreaterThanOrEqual(0.82);
        expect(form.multiplier).toBeLessThanOrEqual(1.18);
      }
    }

    expect(softFootCount / N).toBeGreaterThanOrEqual(0.02);
    expect(lifeGameCount).toBeGreaterThan(200);
    expect(normalCount / N).toBeGreaterThan(0.88);
    expect(normalCount / N).toBeLessThan(0.96);
  });

  it('allows a 70-rated Support to erupt for 1.50+ Rating on a Life Game over N = 10,000 samples', () => {
    const support70 = makePlayer({
      tRole: 'Support',
      ctRole: 'Support',
      isIGL: false,
      attributes: { aim: 70, sense: 70, clutch: 70, utility: 70, comms: 70, mentality: 70 },
      hidden: { potential: 65, attitude: 60, aura: 50, metaFit: 55 },
    });

    const rng = createRng(70150);
    const N = 10_000;
    let lifeGameOver150 = 0;
    let maxRating = 0;

    for (let i = 0; i < N; i += 1) {
      const form = sampleFormMultiplier(support70, rng);
      const rating = calculatePlayerRating(support70, form, { gameVersion: 'CSGO' });
      expect(rating).toBeGreaterThanOrEqual(RATING_MIN);
      expect(rating).toBeLessThanOrEqual(RATING_MAX);
      if (rating > maxRating) maxRating = rating;
      if (form.branch === 'life_game' && rating >= 1.5) {
        lifeGameOver150 += 1;
      }
    }

    expect(lifeGameOver150).toBeGreaterThan(0);
    expect(maxRating).toBeGreaterThanOrEqual(1.5);
  });
});

describe('ratingEngine: derived stats, CS2 meta adaptation, language barrier, and age curve', () => {
  it('derives self-consistent K-D, KPR, surviving, ADR, KAST, Round Swing, and multi-kills', () => {
    const rng = createRng(99);
    const form = { multiplier: 1.32, branch: 'life_game' as const, tier: 'S' as const };
    const stats = derivePlayerMatchStats(1.42, form, 24, rng, 0.8);

    expect(stats.kills).toBeGreaterThan(0);
    expect(stats.deaths).toBeGreaterThanOrEqual(1);
    expect(stats.deaths).toBeLessThanOrEqual(24);
    expect(stats.kpr).toBe(Math.round((stats.kills / 24) * 100) / 100);
    expect(stats.adr).toBeGreaterThan(70);
    expect(stats.kast).toBeGreaterThanOrEqual(42);
    expect(stats.kast).toBeLessThanOrEqual(92);
    expect(stats.surviving).toBeGreaterThanOrEqual(5);
    expect(stats.surviving).toBeLessThanOrEqual(85);
    expect(stats.multiKills).toBeGreaterThanOrEqual(4);
    expect(stats.roundSwing).toBeGreaterThan(0);
    expect(stats.rating).toBe(1.42);
  });

  it('applies CS2 metaFit and international language barrier mitigated by comms and talents', () => {
    const rng = createRng(2023);
    const metaScore = rollCs2MetaFit(['cs2_native'], rng);
    expect(metaScore).toBeGreaterThanOrEqual(0);
    expect(metaScore).toBeLessThanOrEqual(100);

    const cs2Chosen = makePlayer({
      tRole: 'AWPer',
      ctRole: 'AWPer',
      hidden: { potential: 80, attitude: 70, aura: 60, metaFit: 92 },
      talentIds: ['cs2_native'],
    });
    const cs2Victim = makePlayer({
      tRole: 'AWPer',
      ctRole: 'AWPer',
      hidden: { potential: 80, attitude: 70, aura: 60, metaFit: 15 },
      talentIds: ['csgo_relic'],
    });
    expect(calculateCs2MetaMultiplier(cs2Chosen, 'CS2')).toBeGreaterThan(
      calculateCs2MetaMultiplier(cs2Victim, 'CS2'),
    );

    const intlTeam = { isInternational: true, countryCode: 'EU', region: 'EU' as const };
    const lowCommsApac = makePlayer({
      region: 'APAC',
      countryCode: 'CN',
      attributes: { aim: 85, sense: 75, clutch: 75, utility: 70, comms: 35, mentality: 75 },
    });
    const highCommsApac = makePlayer({
      region: 'APAC',
      countryCode: 'CN',
      attributes: { aim: 85, sense: 75, clutch: 75, utility: 70, comms: 92, mentality: 75 },
    });
    const polyglotApac = makePlayer({
      region: 'APAC',
      countryCode: 'CN',
      attributes: { aim: 85, sense: 75, clutch: 75, utility: 70, comms: 35, mentality: 75 },
      talentIds: ['polyglot_comms'],
    });

    const lowMult = calculateLanguageMultiplier(lowCommsApac, intlTeam);
    const highMult = calculateLanguageMultiplier(highCommsApac, intlTeam);
    const polyMult = calculateLanguageMultiplier(polyglotApac, intlTeam);

    expect(lowMult).toBeLessThan(1);
    expect(highMult).toBeGreaterThan(lowMult);
    expect(polyMult).toBe(1);
  });

  it('grows attributes in youth and decays aim after role decayStartAge', () => {
    const young = makePlayer({
      age: 18,
      tRole: 'Entry',
      ctRole: 'Rotator',
      attributes: { aim: 62, sense: 60, clutch: 58, utility: 55, comms: 56, mentality: 60 },
      hidden: { potential: 92, attitude: 88, aura: 60, metaFit: 60 },
    });
    const oldEntry = makePlayer({
      age: 32,
      tRole: 'Entry',
      ctRole: 'Rotator',
      attributes: { aim: 84, sense: 80, clutch: 78, utility: 74, comms: 76, mentality: 80 },
      hidden: { potential: 85, attitude: 50, aura: 60, metaFit: 60 },
    });

    const youngNext = applyAnnualAgeProgression(young, createRng(11));
    expect(youngNext.attributes.aim).toBeGreaterThan(young.attributes.aim);

    const oldNext = applyAnnualAgeProgression(oldEntry, createRng(11));
    expect(oldNext.attributes.aim).toBeLessThan(oldEntry.attributes.aim);

    // Multi-season veteran progression: non-IGL base power must decline monotonically over 4 seasons,
    // while an identical IGL preserves veteran sense/comms better than a non-IGL.
    let vetNonIgl = makePlayer({
      age: 29,
      tRole: 'Trader',
      ctRole: 'Rotator',
      isIGL: false,
      attributes: { aim: 78, sense: 78, clutch: 72, utility: 70, comms: 68, mentality: 72 },
      hidden: { potential: 82, attitude: 60, aura: 55, metaFit: 60 },
    });
    let vetIgl = makePlayer({
      ...vetNonIgl,
      isIGL: true,
      attributes: { ...vetNonIgl.attributes },
      peakAttributes: { ...vetNonIgl.peakAttributes },
    });
    const initialPower = calculateBasePower(vetNonIgl);
    const rngNonIgl = createRng(202609);
    const rngIgl = createRng(202609);
    for (let yr = 0; yr < 4; yr += 1) {
      const nRes = applyAnnualAgeProgression(vetNonIgl, rngNonIgl);
      vetNonIgl = { ...vetNonIgl, age: vetNonIgl.age + 1, ...nRes };
      const iRes = applyAnnualAgeProgression(vetIgl, rngIgl);
      vetIgl = { ...vetIgl, age: vetIgl.age + 1, ...iRes };
    }
    expect(calculateBasePower(vetNonIgl)).toBeLessThan(initialPower - 3);
    expect(vetIgl.attributes.sense).toBeGreaterThan(vetNonIgl.attributes.sense);
    expect(vetIgl.attributes.comms).toBeGreaterThan(vetNonIgl.attributes.comms);
  });
});
