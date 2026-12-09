import { useMemo, useRef, useState } from 'react';
import { CT_ROLES, IGL_MODIFIER, REGIONS, T_ROLES, getEraByYear } from '../data';
import {
  createRng,
  generateRandomPlayerId,
  rollDebutYearOptions,
  rollTalentPool,
} from '../engine';
import { useCareerStore } from '../store';
import type { CTRole, PlayerAttributes, Region, TRole, TalentConfig } from '../types';
import { playLaunchConfirm, playMechanicalTick } from '../utils/sound';
import {
  ATTRIBUTE_META,
  BASE_ATTRIBUTE_DISPLAY,
  GAME_VERSION_LABELS,
  INVITE_RULE_LABELS,
  MAX_SELECTED_TALENTS,
  MAX_SINGLE_ALLOCATION,
  MAX_TALENT_REROLLS,
  MIN_SINGLE_ALLOCATION,
  SETUP_POINT_BUDGET,
  adjustAttributePoint,
  buildSteerSetupInput,
  createBalancedAllocation,
  createEmptyAllocation,
  createRoleSuggestedAllocation,
  executeTalentReroll,
  generateSessionSeed,
  getCountriesForRegion,
  getExcludedTalentIds,
  getRemainingPoints,
  resolveCountryForRegion,
  toggleTalentSelection,
  validateSteerDraft,
  type SteerValidationResult,
} from './setupHelpers';

interface SetupViewProps {
  onBack?: () => void;
  onSwitchToRoulette?: () => void;
}

const RARITY_STYLE: Record<TalentConfig['rarity'], { border: string; badge: string }> = {
  SSR: {
    border: 'border-[var(--accent-gold)]',
    badge: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  },
  SR: {
    border: 'border-[var(--border-strong)]',
    badge: 'border-[var(--accent-blue)] text-[#6ca6d9]',
  },
  R: {
    border: 'border-[var(--border-subtle)]',
    badge: 'border-[var(--border-strong)] text-[var(--text-primary)]',
  },
  N: {
    border: 'border-[var(--border-subtle)]',
    badge: 'border-[var(--border-subtle)] text-[var(--text-secondary)]',
  },
};

export function SetupView({ onBack, onSwitchToRoulette }: SetupViewProps) {
  const startCareer = useCareerStore((s) => s.startCareer);
  const muted = useCareerStore((s) => s.muted);
  const consentWorldlineUpload = useCareerStore((s) => s.consentWorldlineUpload);
  const setConsentWorldlineUpload = useCareerStore((s) => s.setConsentWorldlineUpload);

  const playerIdInputRef = useRef<HTMLInputElement>(null);
  const talentSectionRef = useRef<HTMLElement>(null);
  const attrSectionRef = useRef<HTMLElement>(null);

  const [initialPools] = useState(() => {
    const rng = createRng(generateSessionSeed());
    const years = rollDebutYearOptions(rng, 3);
    const talents = rollTalentPool(rng, 10);
    return { years, talents };
  });

  const [playerId, setPlayerId] = useState('');
  const [realName, setRealName] = useState('');
  const [region, setRegion] = useState<Region>('APAC');
  const [countryCode, setCountryCode] = useState('CN');
  const [tRole, setTRole] = useState<TRole>('Trader');
  const [ctRole, setCTRole] = useState<CTRole>('Rotator');
  const [isIGL, setIsIGL] = useState(false);

  const [yearOptions, setYearOptions] = useState<number[]>(initialPools.years);
  const [debutYear, setDebutYear] = useState<number>(
    initialPools.years[1] ?? initialPools.years[0] ?? 2020,
  );

  const [talentPool, setTalentPool] = useState<TalentConfig[]>(initialPools.talents);
  const [selectedTalentIds, setSelectedTalentIds] = useState<string[]>([]);
  const [rerollsLeft, setRerollsLeft] = useState<number>(MAX_TALENT_REROLLS);

  const [allocatedPoints, setAllocatedPoints] = useState<PlayerAttributes>(() =>
    createBalancedAllocation(),
  );
  const [errors, setErrors] = useState<SteerValidationResult['errors']>({});

  const countriesInRegion = useMemo(() => getCountriesForRegion(region), [region]);
  const excludedTalentIds = useMemo(
    () => getExcludedTalentIds(selectedTalentIds, talentPool),
    [selectedTalentIds, talentPool],
  );
  const remainingPoints = getRemainingPoints(allocatedPoints);

  const handleRandomId = () => {
    const rng = createRng(generateSessionSeed());
    setPlayerId(generateRandomPlayerId(rng));
    setErrors((prev) => ({ ...prev, playerId: undefined }));
    playMechanicalTick(muted);
  };

  const handleRegionChange = (nextRegion: Region) => {
    setRegion(nextRegion);
    setCountryCode((prev) => resolveCountryForRegion(nextRegion, prev));
    playMechanicalTick(muted);
  };

  const handleRerollYears = () => {
    const rng = createRng(generateSessionSeed());
    const nextYears = rollDebutYearOptions(rng, 3);
    setYearOptions(nextYears);
    setDebutYear(nextYears[1] ?? nextYears[0] ?? 2020);
    playMechanicalTick(muted);
  };

  const handleRerollTalents = () => {
    const result = executeTalentReroll(rerollsLeft, talentPool, selectedTalentIds, () =>
      rollTalentPool(createRng(generateSessionSeed()), 10),
    );
    if (!result.didReroll) return;
    setRerollsLeft(result.rerollsLeft);
    setTalentPool(result.talentPool);
    setSelectedTalentIds(result.selectedTalentIds);
    setErrors((prev) => ({ ...prev, talents: undefined }));
    playMechanicalTick(muted);
  };

  const handleToggleTalent = (talentId: string) => {
    const next = toggleTalentSelection(talentId, selectedTalentIds, talentPool);
    setSelectedTalentIds(next);
    setErrors((prev) => ({ ...prev, talents: undefined }));
    playMechanicalTick(muted);
  };

  const handleAdjustAttr = (key: keyof PlayerAttributes, delta: number) => {
    setAllocatedPoints((prev) => adjustAttributePoint(prev, key, delta));
    setErrors((prev) => ({ ...prev, points: undefined }));
    playMechanicalTick(muted);
  };

  const handleSteerSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const draft = {
      playerId,
      realName,
      region,
      countryCode,
      tRole,
      ctRole,
      isIGL,
      debutYear,
      selectedTalentIds,
      allocatedPoints,
    };

    const validation = validateSteerDraft(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      if (validation.errors.playerId) {
        playerIdInputRef.current?.focus();
      } else if (validation.errors.talents) {
        talentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (validation.errors.points) {
        attrSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const setupInput = buildSteerSetupInput(draft, generateSessionSeed());
    playLaunchConfirm(muted);
    startCareer(setupInput);
  };

  return (
    <main id="main-content" className="mx-auto max-w-[960px] px-3 py-4 sm:px-4 sm:py-5">
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        {/* Compact Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="text-[20px] font-bold leading-tight text-[var(--text-primary)] [text-wrap:balance]">
              掌舵建档
            </h1>
            <span
              translate="no"
              className="font-num border border-[var(--accent-blue)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#6ca6d9]"
            >
              STEER
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {onSwitchToRoulette ? (
              <button
                type="button"
                onClick={() => {
                  playMechanicalTick(muted);
                  onSwitchToRoulette();
                }}
                className="h-9 border border-[var(--accent-gold)]/70 bg-[var(--bg-base)] px-2.5 text-[12px] font-medium text-[var(--accent-gold)] transition-[transform,border-color,background-color] duration-150 hover:border-[var(--accent-gold)] hover:bg-[var(--bg-panel)] active:scale-[0.97] sm:h-8"
              >
                切换转盘模式
              </button>
            ) : null}
            {onBack ? (
              <button
                type="button"
                onClick={() => {
                  playMechanicalTick(muted);
                  onBack();
                }}
                className="h-9 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
              >
                返回主页
              </button>
            ) : null}
          </div>
        </div>

        <form onSubmit={handleSteerSubmit} noValidate className="divide-y divide-[var(--border-subtle)]">
          {/* Identity & Region/Country */}
          <section className="space-y-4 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">身份与国籍</h2>
              <span className="font-num text-[11px] text-[var(--text-secondary)]">
                4 赛区 · 35 国 · [{countryCode}]
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="setup-player-id"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  游戏 ID <span aria-hidden="true" className="text-[var(--accent-red)]">*</span>
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    ref={playerIdInputRef}
                    id="setup-player-id"
                    name="playerId"
                    type="text"
                    required
                    maxLength={20}
                    autoComplete="off"
                    spellCheck={false}
                    value={playerId}
                    onChange={(e) => {
                      setPlayerId(e.target.value);
                      if (errors.playerId) setErrors((prev) => ({ ...prev, playerId: undefined }));
                    }}
                    placeholder="如 ZywOo、donk…"
                    aria-invalid={Boolean(errors.playerId)}
                    aria-describedby={errors.playerId ? 'setup-player-id-error' : undefined}
                    className={`h-9 min-w-0 flex-1 border bg-[var(--bg-base)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/80 ${
                      errors.playerId
                        ? 'border-[var(--accent-red)]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleRandomId}
                    aria-label="随机生成游戏 ID"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-[12px] text-[var(--text-primary)] transition-[transform,background-color,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <rect x="2" y="2" width="12" height="12" />
                      <circle cx="5.5" cy="5.5" r="0.9" fill="currentColor" />
                      <circle cx="10.5" cy="10.5" r="0.9" fill="currentColor" />
                      <circle cx="10.5" cy="5.5" r="0.9" fill="currentColor" />
                      <circle cx="5.5" cy="10.5" r="0.9" fill="currentColor" />
                    </svg>
                    <span>随机</span>
                  </button>
                </div>
                {errors.playerId ? (
                  <p
                    id="setup-player-id-error"
                    role="alert"
                    aria-live="polite"
                    className="mt-1 text-[11px] text-[#e07070]"
                  >
                    {errors.playerId}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="setup-real-name"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  真实姓名（选填）
                </label>
                <input
                  id="setup-real-name"
                  name="realName"
                  type="text"
                  maxLength={32}
                  autoComplete="off"
                  value={realName}
                  onChange={(e) => setRealName(e.target.value)}
                  placeholder="如 Mathieu Herbaut…"
                  className="mt-1 h-9 w-full border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/80"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {REGIONS.map((reg) => {
                  const active = reg.id === region;
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleRegionChange(reg.id)}
                      className={`flex items-center justify-between border px-2.5 py-2 text-[12px] transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent-blue)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{reg.name}</span>
                      <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                        {reg.id}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="选择国籍"
                className="grid grid-cols-2 gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2 sm:grid-cols-4 md:grid-cols-5"
              >
                {countriesInRegion.map((c) => {
                  const active = c.code === countryCode;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCountryCode(c.code);
                        playMechanicalTick(muted);
                      }}
                      className={`flex items-center gap-1.5 border px-2 py-1.5 text-left text-[12px] transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        translate="no"
                        className={`font-num shrink-0 border px-1 py-0.5 text-[11px] leading-none ${
                          active
                            ? 'border-[var(--accent-blue)] text-[var(--text-primary)]'
                            : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {c.code}
                      </span>
                      <span className="truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Dual T/CT Roles & Standalone IGL */}
          <section className="space-y-3.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">攻防位置与指挥</h2>
              <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                T {tRole} / CT {ctRole}
                {isIGL ? ' / IGL' : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* T-Side 5 options */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[var(--accent-gold)]">
                    进攻方 <span translate="no">T-Side</span>
                  </span>
                  <span className="font-num text-[11px] text-[var(--text-secondary)]">5 选 1</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {T_ROLES.map((role) => {
                    const active = tRole === role.id;
                    return (
                      <button
                        key={`T_${role.id}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setTRole(role.id as TRole);
                          playMechanicalTick(muted);
                        }}
                        className={`flex items-center justify-between border px-3 py-2 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] ${
                          active
                            ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span translate="no" className="font-num text-[12px] font-semibold">
                            {role.id}
                          </span>
                          <span className="truncate text-[12px]">{role.displayName}</span>
                        </div>
                        <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                          {role.ratingBias.toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CT-Side 4 options */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#6ca6d9]">
                    防守方 <span translate="no">CT-Side</span>
                  </span>
                  <span className="font-num text-[11px] text-[var(--text-secondary)]">4 选 1</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {CT_ROLES.map((role) => {
                    const active = ctRole === role.id;
                    return (
                      <button
                        key={`CT_${role.id}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setCTRole(role.id as CTRole);
                          playMechanicalTick(muted);
                        }}
                        className={`flex items-center justify-between border px-3 py-2 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] ${
                          active
                            ? 'border-[var(--accent-blue)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span translate="no" className="font-num text-[12px] font-semibold">
                            {role.id}
                          </span>
                          <span className="truncate text-[12px]">{role.displayName}</span>
                        </div>
                        <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                          {role.ratingBias.toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Standalone IGL toggle */}
            <label className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2.5 transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)]">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  name="isIGL"
                  checked={isIGL}
                  onChange={(e) => {
                    setIsIGL(e.target.checked);
                    playMechanicalTick(muted);
                  }}
                  className="h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
                />
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                  兼任队内指挥 (<span translate="no">IGL</span>)
                </span>
              </span>
              <span className="font-num border border-[var(--border-strong)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]">
                Rating {Math.round(IGL_MODIFIER.ratingDebuffRange[0] * 100)}% ~{' '}
                {Math.round(IGL_MODIFIER.ratingDebuffRange[1] * 100)}% · 寿命 +
                {IGL_MODIFIER.retirementGraceYears} 年 · 决赛洞察
              </span>
            </label>
          </section>

          {/* Debut Era (3 pick 1) */}
          <section className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">出道年代</h2>
                <span className="font-num text-[11px] text-[var(--text-secondary)]">3 选 1</span>
              </div>
              <button
                type="button"
                onClick={handleRerollYears}
                className="shrink-0 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
              >
                重抽年代
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {yearOptions.map((yr) => {
                const era = getEraByYear(yr);
                const active = debutYear === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDebutYear(yr);
                      playMechanicalTick(muted);
                    }}
                    className={`flex flex-col justify-between border p-3 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] ${
                      active
                        ? 'border-[var(--accent-blue)] bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-base)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-num text-[20px] font-semibold text-[var(--text-primary)]">
                        {yr}
                      </span>
                      <span
                        translate="no"
                        className="font-num border border-[var(--border-strong)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]"
                      >
                        {era ? GAME_VERSION_LABELS[era.gameVersion] : 'CS'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-primary)]">
                        {era ? INVITE_RULE_LABELS[era.inviteRule] : '史实赛历'}
                      </span>
                      <span className="font-num text-[11px] text-[var(--text-secondary)]">
                        {era?.schedule.length ?? 0} 站
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Talent 10-pull pick 3 (Max 3 rerolls, auto-clears selection) */}
          <section ref={talentSectionRef} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">开局天赋</h2>
                <span className="font-num text-[11px] text-[var(--text-secondary)]">十连选 3</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-num border border-[var(--border-strong)] bg-[var(--bg-base)] px-2 py-1 text-[11px] text-[var(--text-primary)]">
                  已选 {selectedTalentIds.length}/{MAX_SELECTED_TALENTS}
                </span>
                <button
                  type="button"
                  data-testid="talent-reroll-btn"
                  disabled={rerollsLeft <= 0}
                  onClick={handleRerollTalents}
                  className="font-num border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px] text-[var(--text-primary)] transition-[transform,border-color,opacity] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97] disabled:opacity-45"
                >
                  重抽 ({rerollsLeft}/{MAX_TALENT_REROLLS})
                </button>
              </div>
            </div>

            {errors.talents ? (
              <p role="alert" aria-live="polite" className="text-[12px] text-[#e07070]">
                {errors.talents}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {talentPool.map((talent) => {
                const selected = selectedTalentIds.includes(talent.id);
                const isExcluded = excludedTalentIds.has(talent.id);
                const reachedMax = !selected && selectedTalentIds.length >= MAX_SELECTED_TALENTS;
                const disabled = !selected && (isExcluded || reachedMax);
                const rarityVisual = RARITY_STYLE[talent.rarity];

                return (
                  <button
                    key={talent.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => handleToggleTalent(talent.id)}
                    className={`flex flex-col justify-between border p-2.5 text-left transition-[transform,background-color,border-color,opacity] duration-150 ${
                      selected
                        ? talent.rarity === 'SSR'
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                          : 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15'
                        : disabled
                          ? 'border-[var(--border-subtle)] bg-[var(--bg-base)] opacity-45'
                          : `${rarityVisual.border} bg-[var(--bg-base)] hover:bg-[var(--bg-elevated)] active:scale-[0.99]`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          translate="no"
                          className={`font-num shrink-0 border px-1 py-0.5 text-[11px] font-semibold leading-none ${rarityVisual.badge}`}
                        >
                          {talent.rarity}
                        </span>
                        <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                          {talent.name}
                        </span>
                      </div>
                      <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                        {selected ? '已选' : isExcluded ? '互斥' : reachedMax ? '已满' : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">{talent.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 60-Point 6-Attribute Allocation */}
          <section ref={attrSectionRef} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">六维分配</h2>
                <span className="font-num text-[11px] text-[var(--text-secondary)]">
                  底分 {BASE_ATTRIBUTE_DISPLAY} · 上限 +{MAX_SINGLE_ALLOCATION}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  aria-live="polite"
                  className={`font-num border px-2 py-1 text-[12px] font-semibold ${
                    remainingPoints === 0
                      ? 'border-[var(--accent-green)] text-[var(--accent-green)]'
                      : 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                  }`}
                >
                  剩余 {remainingPoints}/{SETUP_POINT_BUDGET}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAllocatedPoints(createRoleSuggestedAllocation(tRole, ctRole, isIGL));
                    setErrors((prev) => ({ ...prev, points: undefined }));
                    playMechanicalTick(muted);
                  }}
                  className="border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
                >
                  位置推荐
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocatedPoints(createBalancedAllocation());
                    setErrors((prev) => ({ ...prev, points: undefined }));
                    playMechanicalTick(muted);
                  }}
                  className="border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
                >
                  均衡
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocatedPoints(createEmptyAllocation());
                    playMechanicalTick(muted);
                  }}
                  className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.97]"
                >
                  清零
                </button>
              </div>
            </div>

            {errors.points ? (
              <p role="alert" aria-live="polite" className="text-[12px] text-[#e07070]">
                {errors.points}
              </p>
            ) : null}

            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-base)]">
              {ATTRIBUTE_META.map((meta) => {
                const added = allocatedPoints[meta.key];
                const total = BASE_ATTRIBUTE_DISPLAY + added;
                const displayScale = (total / 10).toFixed(1);
                const pct = Math.min(100, Math.round((total / 100) * 100));
                const canDec = added > MIN_SINGLE_ALLOCATION;
                const canInc = added < MAX_SINGLE_ALLOCATION && remainingPoints > 0;

                return (
                  <div
                    key={meta.key}
                    className="grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-[152px_minmax(0,1fr)_auto]"
                  >
                    <div className="flex items-baseline justify-between sm:block">
                      <div className="flex items-center gap-1.5">
                        <span
                          translate="no"
                          className="font-num text-[11px] font-semibold text-[var(--text-secondary)]"
                        >
                          {meta.code}
                        </span>
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">{meta.hint}</p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden bg-[var(--bg-panel)]">
                        <div
                          style={{ transform: `scaleX(${pct / 100})` }}
                          className="h-full w-full origin-left bg-[var(--accent-blue)] transition-transform duration-150"
                        />
                      </div>
                      <span className="font-num w-20 shrink-0 text-right text-[12px] text-[var(--text-primary)]">
                        {displayScale}
                        <span className="ml-1 text-[11px] text-[var(--text-secondary)]">
                          (+{added})
                        </span>
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1">
                      <button
                        type="button"
                        disabled={!canDec}
                        aria-label={`${meta.label} 减少 5 点`}
                        onClick={() => handleAdjustAttr(meta.key, -5)}
                        className="font-num h-9 w-9 border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.95] disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        disabled={!canDec}
                        aria-label={`${meta.label} 减少 1 点`}
                        onClick={() => handleAdjustAttr(meta.key, -1)}
                        className="font-num h-9 w-9 border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.95] disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        disabled={!canInc}
                        aria-label={`${meta.label} 增加 1 点`}
                        onClick={() => handleAdjustAttr(meta.key, 1)}
                        className="font-num h-9 w-9 border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.95] disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        disabled={!canInc}
                        aria-label={`${meta.label} 增加 5 点`}
                        onClick={() => handleAdjustAttr(meta.key, 5)}
                        className="font-num h-9 w-9 border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.95] disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Launch Footer */}
          <div className="flex flex-col gap-3 bg-[var(--bg-elevated)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
              <input
                type="checkbox"
                name="consentWorldlineUpload"
                checked={consentWorldlineUpload}
                onChange={(e) => setConsentWorldlineUpload(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
              />
              <span>匿名上传世界线成就</span>
            </label>

            <button
              type="submit"
              className="h-10 shrink-0 border border-[var(--accent-blue)] bg-[#2e689b] px-5 text-[13px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
            >
              进入职业赛场
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
