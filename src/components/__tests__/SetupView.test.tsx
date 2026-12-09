import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COUNTRIES, REGIONS, TALENTS } from '../../data';
import { EMOJI_PATTERN } from '../../engine';
import { createCareerStore, createMetaStore } from '../../store';
import type { Region } from '../../types';
import { DestinyRoulette } from '../DestinyRoulette';
import { SetupView } from '../SetupView';
import { TopBar } from '../TopBar';
import { HallOfFameModal, WorldlineModal } from '../TopBarModals';
import {
  MAX_SELECTED_TALENTS,
  MAX_SINGLE_ALLOCATION,
  MIN_SINGLE_ALLOCATION,
  SETUP_POINT_BUDGET,
  adjustAttributePoint,
  buildSteerSetupInput,
  createBalancedAllocation,
  createEmptyAllocation,
  createRoleSuggestedAllocation,
  getCountriesForRegion,
  getExcludedTalentIds,
  getRemainingPoints,
  hasExclusiveTalentConflict,
  prepareDestinyRoll,
  resolveCountryForRegion,
  sumAllocatedPoints,
  toggleTalentSelection,
  validateSteerDraft,
} from '../setupHelpers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const COMPONENTS_DIR = join(__dirname, '..');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === '__tests__') continue;
      results.push(...collectTsFiles(full));
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('SetupView: 60-point attribute allocation constraints', () => {
  it('enforces budget cap, single-stat bounds, reset, and synced remaining points without overflow', () => {
    const empty = createEmptyAllocation();
    expect(sumAllocatedPoints(empty)).toBe(0);
    expect(getRemainingPoints(empty)).toBe(SETUP_POINT_BUDGET);

    // Lower bound: cannot go below 0
    const underflow = adjustAttributePoint(empty, 'aim', -5);
    expect(underflow.aim).toBe(MIN_SINGLE_ALLOCATION);
    expect(getRemainingPoints(underflow)).toBe(SETUP_POINT_BUDGET);

    // Upper bound on a single attribute: cannot exceed MAX_SINGLE_ALLOCATION (30)
    let alloc = adjustAttributePoint(empty, 'aim', 50);
    expect(alloc.aim).toBe(MAX_SINGLE_ALLOCATION);
    expect(getRemainingPoints(alloc)).toBe(SETUP_POINT_BUDGET - MAX_SINGLE_ALLOCATION);

    // Fill another stat to cap (30 + 30 = 60 -> 0 remaining)
    alloc = adjustAttributePoint(alloc, 'sense', 30);
    expect(sumAllocatedPoints(alloc)).toBe(SETUP_POINT_BUDGET);
    expect(getRemainingPoints(alloc)).toBe(0);

    // Cannot add more points anywhere once remaining is 0
    const blocked = adjustAttributePoint(alloc, 'clutch', 5);
    expect(blocked.clutch).toBe(0);
    expect(sumAllocatedPoints(blocked)).toBe(SETUP_POINT_BUDGET);

    // Decrement frees exact points and partial +5 clamps to remaining
    const freed = adjustAttributePoint(alloc, 'aim', -2);
    expect(getRemainingPoints(freed)).toBe(2);
    const partialAdd = adjustAttributePoint(freed, 'clutch', 5);
    expect(partialAdd.clutch).toBe(2);
    expect(getRemainingPoints(partialAdd)).toBe(0);
    expect(sumAllocatedPoints(partialAdd)).toBe(SETUP_POINT_BUDGET);

    // Balanced & role-suggested presets sum cleanly to exact 60 points within bounds
    const balanced = createBalancedAllocation();
    expect(sumAllocatedPoints(balanced)).toBe(SETUP_POINT_BUDGET);
    expect(getRemainingPoints(balanced)).toBe(0);

    const suggested = createRoleSuggestedAllocation('AWPer', 'AWPer', true);
    expect(sumAllocatedPoints(suggested)).toBe(SETUP_POINT_BUDGET);
    for (const value of Object.values(suggested)) {
      expect(value).toBeGreaterThanOrEqual(MIN_SINGLE_ALLOCATION);
      expect(value).toBeLessThanOrEqual(MAX_SINGLE_ALLOCATION);
    }
  });
});

describe('SetupView: talent 10-pull pick-3 and mutual exclusion', () => {
  it('caps selection at 3 and disables exclusiveWith talents bidirectionally', () => {
    const lanBeast = TALENTS.find((t) => t.id === 'lan_stage_beast')!;
    const onlineWarrior = TALENTS.find((t) => t.id === 'online_warrior')!;
    const finalChoker = TALENTS.find((t) => t.id === 'final_choker')!;
    const pool = [
      lanBeast,
      onlineWarrior,
      finalChoker,
      ...TALENTS.filter(
        (t) =>
          t.id !== lanBeast.id &&
          t.id !== onlineWarrior.id &&
          t.id !== finalChoker.id,
      ).slice(0, 7),
    ];
    expect(pool).toHaveLength(10);

    // Select lan_stage_beast -> online_warrior and final_choker must be excluded
    let selected = toggleTalentSelection(lanBeast.id, [], pool);
    expect(selected).toEqual([lanBeast.id]);

    const excluded = getExcludedTalentIds(selected, pool);
    expect(excluded.has(onlineWarrior.id)).toBe(true);
    expect(excluded.has(finalChoker.id)).toBe(true);

    // Attempting to select an excluded talent is ignored
    selected = toggleTalentSelection(onlineWarrior.id, selected, pool);
    expect(selected).toEqual([lanBeast.id]);

    // Pick 2 more compatible talents to hit cap = 3
    for (const candidate of pool) {
      if (selected.length >= MAX_SELECTED_TALENTS) break;
      selected = toggleTalentSelection(candidate.id, selected, pool);
    }
    expect(selected).toHaveLength(MAX_SELECTED_TALENTS);
    expect(hasExclusiveTalentConflict(selected)).toBe(false);

    // Attempting to add a 4th talent is blocked
    const extraCandidate = pool.find(
      (t) => !selected.includes(t.id) && !getExcludedTalentIds(selected, pool).has(t.id),
    );
    if (extraCandidate) {
      expect(toggleTalentSelection(extraCandidate.id, selected, pool)).toHaveLength(
        MAX_SELECTED_TALENTS,
      );
    }

    // Deselecting lan_stage_beast unlocks online_warrior again
    const afterDeselect = toggleTalentSelection(lanBeast.id, selected, pool);
    expect(afterDeselect).not.toContain(lanBeast.id);
    expect(getExcludedTalentIds(afterDeselect, pool).has(onlineWarrior.id)).toBe(false);

    // Direct conflict check blocks submitting 3 talents containing a mutually exclusive pair
    const compatibleThird = pool.find(
      (t) =>
        t.id !== lanBeast.id &&
        t.id !== onlineWarrior.id &&
        !t.exclusiveWith.includes(lanBeast.id) &&
        !t.exclusiveWith.includes(onlineWarrior.id),
    )!;
    const conflictValidation = validateSteerDraft({
      playerId: 'testPro',
      realName: '',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'Entry',
      ctRole: 'Anchor',
      isIGL: false,
      debutYear: 2022,
      selectedTalentIds: [lanBeast.id, onlineWarrior.id, compatibleThird.id],
      allocatedPoints: createBalancedAllocation(),
    });
    expect(conflictValidation.valid).toBe(false);
    expect(conflictValidation.errors.talents).toContain('互斥');

    // Selecting fewer than 3 talents or duplicates is blocked so 10-pull cannot be silently bypassed
    const underSelectedValidation = validateSteerDraft({
      playerId: 'testPro',
      realName: '',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'Entry',
      ctRole: 'Anchor',
      isIGL: false,
      debutYear: 2022,
      selectedTalentIds: [],
      allocatedPoints: createBalancedAllocation(),
    });
    expect(underSelectedValidation.valid).toBe(false);
    expect(underSelectedValidation.errors.talents).toContain('选满 3 个');

    const duplicateValidation = validateSteerDraft({
      playerId: 'testPro',
      realName: '',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'Entry',
      ctRole: 'Anchor',
      isIGL: false,
      debutYear: 2022,
      selectedTalentIds: [compatibleThird.id, compatibleThird.id, lanBeast.id],
      allocatedPoints: createBalancedAllocation(),
    });
    expect(duplicateValidation.valid).toBe(false);
    expect(duplicateValidation.errors.talents).toContain('重复');
  });
});

describe('SetupView: region/country linkage and dual-mode career initialization', () => {
  it('filters all 35 countries accurately across the 4 community regions', () => {
    const expectedCounts: Record<Region, number> = {
      EU: 20,
      CIS: 3,
      APAC: 6,
      AM: 6,
    };

    let total = 0;
    for (const reg of REGIONS) {
      const list = getCountriesForRegion(reg.id);
      expect(list).toHaveLength(expectedCounts[reg.id]);
      total += list.length;

      // Switching region resolves to a country strictly belonging to that region
      const resolved = resolveCountryForRegion(reg.id, 'INVALID_CODE');
      expect(list.some((c) => c.code === resolved)).toBe(true);
    }
    expect(total).toBe(COUNTRIES.length);
    expect(total).toBe(35);

    // Preserves country if it already belongs to target region
    expect(resolveCountryForRegion('APAC', 'CN')).toBe('CN');
    expect(resolveCountryForRegion('EU', 'CN')).toBe('DK');
  });

  it('initializes careerStore cleanly into CareerView in both steer mode and destiny mode (including skip animation)', () => {
    const metaStore = createMetaStore(null);
    const careerStore = createCareerStore(metaStore);
    expect(careerStore.getState().view).toBe('setup');

    // 1. Steer mode validation rejects empty ID, unselected talents, and leftover points
    const invalidDraft = validateSteerDraft({
      playerId: '   ',
      realName: '',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'AWPer',
      ctRole: 'AWPer',
      isIGL: true,
      debutYear: 2021,
      selectedTalentIds: [],
      allocatedPoints: createEmptyAllocation(),
    });
    expect(invalidDraft.valid).toBe(false);
    expect(invalidDraft.errors.playerId).toBeTruthy();
    expect(invalidDraft.errors.talents).toBeTruthy();
    expect(invalidDraft.errors.points).toBeTruthy();

    // 2. Steer mode valid submit transitions store to CareerView with matching snapshot
    const steerInput = buildSteerSetupInput(
      {
        playerId: 'cnSniper',
        realName: 'Chen Test',
        region: 'APAC',
        countryCode: 'CN',
        tRole: 'AWPer',
        ctRole: 'AWPer',
        isIGL: true,
        debutYear: 2022,
        selectedTalentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
        allocatedPoints: createRoleSuggestedAllocation('AWPer', 'AWPer', true),
      },
      202606,
    );
    careerStore.getState().startCareer(steerInput);

    const steerState = careerStore.getState();
    expect(steerState.view).toBe('career');
    expect(steerState.career?.modeConfig.mode).toBe('steer');
    expect(steerState.career?.player.id).toBe('cnSniper');
    expect(steerState.career?.player.countryCode).toBe('CN');
    expect(steerState.career?.player.tRole).toBe('AWPer');
    expect(steerState.career?.player.ctRole).toBe('AWPer');
    expect(steerState.career?.player.isIGL).toBe(true);
    expect(steerState.career?.player.debutYear).toBe(2022);
    expect(steerState.career?.player.talentIds).toEqual([
      'lan_stage_beast',
      'iron_mental',
      'polyglot_comms',
    ]);

    // 3. Destiny mode roulette preview matches exact committed CareerState (and skipAnimations works directly)
    careerStore.getState().resetCareer();
    expect(careerStore.getState().view).toBe('setup');

    const destinySeed = 889977;
    const preview = prepareDestinyRoll(destinySeed);
    expect(preview.player.id.length).toBeGreaterThan(0);
    expect(preview.talents).toHaveLength(3);
    expect(hasExclusiveTalentConflict(preview.player.talentIds)).toBe(false);

    careerStore.getState().toggleSkipAnimations();
    expect(careerStore.getState().skipAnimations).toBe(true);

    careerStore.getState().startCareer({ mode: 'destiny', seed: destinySeed });
    const destinyState = careerStore.getState();
    expect(destinyState.view).toBe('career');
    expect(destinyState.career?.modeConfig.mode).toBe('destiny');
    expect(destinyState.career?.player.id).toBe(preview.player.id);
    expect(destinyState.career?.player.countryCode).toBe(preview.player.countryCode);
    expect(destinyState.career?.player.debutYear).toBe(preview.player.debutYear);
    expect(destinyState.career?.player.talentIds).toEqual(preview.player.talentIds);
  });

  it('renders TopBar, SetupView (steer & destiny), DestinyRoulette, and Modals cleanly with zero emoji', () => {
    const offlineStats = { status: 'offline' as const, data: null };
    const topBarHtml = renderToStaticMarkup(
      <TopBar activeMode="steer" worldlineStats={offlineStats} />,
    );
    expect(topBarHtml).toContain('CAREER SIMULATOR');
    expect(topBarHtml).toContain('全服世界线');
    expect(topBarHtml).toContain('名人堂与图鉴');
    expect(topBarHtml).toContain('GitHub');
    expect(EMOJI_PATTERN.test(topBarHtml)).toBe(false);

    const steerHtml = renderToStaticMarkup(
      <SetupView mode="steer" onModeChange={() => {}} worldlineStats={offlineStats} />,
    );
    expect(steerHtml).toContain('职业选手建档');
    expect(steerHtml).toContain('T-Side');
    expect(steerHtml).toContain('CT-Side');
    expect(steerHtml).toContain('IGL');
    expect(steerHtml).toContain('匿名上传全服世界线成就');
    expect(steerHtml).toContain('id="setup-mode-tab-steer"');
    expect(steerHtml).toContain('tabindex="-1"');
    expect(EMOJI_PATTERN.test(steerHtml)).toBe(false);

    const destinyHtml = renderToStaticMarkup(
      <SetupView mode="destiny" onModeChange={() => {}} worldlineStats={offlineStats} />,
    );
    expect(destinyHtml).toContain('启动天命转盘');
    expect(EMOJI_PATTERN.test(destinyHtml)).toBe(false);

    const preview = { ...prepareDestinyRoll(424242), inviteRule: 'VRS' as const };
    const rouletteHtml = renderToStaticMarkup(
      <DestinyRoulette preview={preview} muted onComplete={() => {}} />,
    );
    expect(rouletteHtml).toContain('跳过动画并直接开局');
    expect(rouletteHtml).toContain(preview.player.id);
    expect(rouletteHtml).toContain('(VRS 开放时代)');
    expect(EMOJI_PATTERN.test(rouletteHtml)).toBe(false);

    const worldlineModalHtml = renderToStaticMarkup(
      <WorldlineModal stats={offlineStats} onClose={() => {}} />,
    );
    expect(worldlineModalHtml).toContain('全服世界线统计');
    expect(EMOJI_PATTERN.test(worldlineModalHtml)).toBe(false);

    const hofModalHtml = renderToStaticMarkup(<HallOfFameModal onClose={() => {}} />);
    expect(hofModalHtml).toContain('名人堂与成就图鉴');
    expect(hofModalHtml).toContain('tabindex="-1"');
    expect(EMOJI_PATTERN.test(hofModalHtml)).toBe(false);
  });
});

describe('DESIGN.md redline: zero Unicode Emoji static scan across src/components/', () => {
  it('contains zero Unicode Emoji characters in any src/components/ source file', () => {
    const files = collectTsFiles(COMPONENTS_DIR);
    expect(files.length).toBeGreaterThanOrEqual(5);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      if (EMOJI_PATTERN.test(content)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);
  });
});
