import { useMemo, useRef, useState } from 'react';
import { CT_ROLES, IGL_MODIFIER, REGIONS, T_ROLES, getEraByYear } from '../data';
import {
  createRng,
  generateRandomPlayerId,
  rollDebutYearOptions,
  rollTalentPool,
} from '../engine';
import { useCareerStore } from '../store';
import type { CTRole, GameMode, PlayerAttributes, Region, TRole, TalentConfig } from '../types';
import { playLaunchConfirm, playMechanicalTick } from '../utils/sound';
import { DestinyRoulette } from './DestinyRoulette';
import {
  ATTRIBUTE_META,
  BASE_ATTRIBUTE_DISPLAY,
  GAME_VERSION_LABELS,
  INVITE_RULE_LABELS,
  MAX_SELECTED_TALENTS,
  MAX_SINGLE_ALLOCATION,
  MIN_SINGLE_ALLOCATION,
  SETUP_POINT_BUDGET,
  adjustAttributePoint,
  buildSteerSetupInput,
  createBalancedAllocation,
  createEmptyAllocation,
  createRoleSuggestedAllocation,
  generateSessionSeed,
  getCountriesForRegion,
  getExcludedTalentIds,
  getRemainingPoints,
  prepareDestinyRoll,
  resolveCountryForRegion,
  toggleTalentSelection,
  validateSteerDraft,
  type DestinyRollPreview,
  type SteerValidationResult,
} from './setupHelpers';
import { WorldlineStatsContent } from './WorldlineStatsPanel';
import type { WorldlineStatsState } from './useWorldlineStats';

interface SetupViewProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  worldlineStats: WorldlineStatsState;
}

const RARITY_STYLE: Record<TalentConfig['rarity'], { border: string; badge: string }> = {
  SSR: {
    border: 'border-[var(--accent-gold)]',
    badge: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  },
  SR: {
    border: 'border-[var(--border-strong)]',
    badge: 'border-[var(--accent-blue)] text-[var(--accent-blue)]',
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

export function SetupView({ mode, onModeChange, worldlineStats }: SetupViewProps) {
  const startCareer = useCareerStore((s) => s.startCareer);
  const muted = useCareerStore((s) => s.muted);
  const skipAnimations = useCareerStore((s) => s.skipAnimations);
  const toggleSkipAnimations = useCareerStore((s) => s.toggleSkipAnimations);
  const consentWorldlineUpload = useCareerStore((s) => s.consentWorldlineUpload);
  const setConsentWorldlineUpload = useCareerStore((s) => s.setConsentWorldlineUpload);

  const playerIdInputRef = useRef<HTMLInputElement>(null);
  const talentSectionRef = useRef<HTMLElement>(null);
  const attrSectionRef = useRef<HTMLElement>(null);
  const steerTabRef = useRef<HTMLButtonElement>(null);
  const destinyTabRef = useRef<HTMLButtonElement>(null);

  // Initial deterministic rolls for debut years & 10-pull talent pool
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
  const [debutYear, setDebutYear] = useState<number>(initialPools.years[1] ?? initialPools.years[0] ?? 2020);

  const [talentPool, setTalentPool] = useState<TalentConfig[]>(initialPools.talents);
  const [selectedTalentIds, setSelectedTalentIds] = useState<string[]>([]);

  const [allocatedPoints, setAllocatedPoints] = useState<PlayerAttributes>(() =>
    createBalancedAllocation(),
  );
  const [errors, setErrors] = useState<SteerValidationResult['errors']>({});

  // Destiny roulette active roll preview
  const [destinyPreview, setDestinyPreview] = useState<DestinyRollPreview | null>(null);

  const countriesInRegion = useMemo(() => getCountriesForRegion(region), [region]);
  const excludedTalentIds = useMemo(
    () => getExcludedTalentIds(selectedTalentIds, talentPool),
    [selectedTalentIds, talentPool],
  );
  const remainingPoints = getRemainingPoints(allocatedPoints);

  const handleModeSwitch = (nextMode: GameMode, moveFocus = false) => {
    if (nextMode === mode) return;
    playMechanicalTick(muted);
    setDestinyPreview(null);
    onModeChange(nextMode);
    if (moveFocus) {
      (nextMode === 'steer' ? steerTabRef : destinyTabRef).current?.focus();
    }
  };

  const handleRandomId = () => {
    const rng = createRng(generateSessionSeed());
    const generated = generateRandomPlayerId(rng);
    setPlayerId(generated);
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
    const rng = createRng(generateSessionSeed());
    const nextPool = rollTalentPool(rng, 10);
    setTalentPool(nextPool);
    setSelectedTalentIds([]);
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

  const handleLaunchDestiny = () => {
    const seed = generateSessionSeed();
    if (skipAnimations) {
      playLaunchConfirm(muted);
      startCareer({ mode: 'destiny', seed });
      return;
    }
    playMechanicalTick(muted);
    setDestinyPreview(prepareDestinyRoll(seed));
  };

  const handleCompleteDestiny = (seed: number) => {
    startCareer({ mode: 'destiny', seed });
  };

  return (
    <main id="main-content" className="mx-auto max-w-[1200px] px-3 py-4 sm:px-4 sm:py-5">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_316px]">
        {/* Left Main Workspace */}
        <div className="min-w-0 border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
          {/* Header & Mode Switcher */}
          <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-[20px] font-semibold leading-tight text-[var(--text-primary)] [text-wrap:balance]">
                职业选手建档
              </h1>
              <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                真实 2014-2027 CS 赛事世界线 · 动态加权概率演进 · 一键开启 3 分钟职业生涯
              </p>
            </div>

            <div
              role="tablist"
              aria-label="模拟模式切换"
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  handleModeSwitch(mode === 'steer' ? 'destiny' : 'steer', true);
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  handleModeSwitch('steer', true);
                } else if (e.key === 'End') {
                  e.preventDefault();
                  handleModeSwitch('destiny', true);
                }
              }}
              className="grid shrink-0 grid-cols-2 border border-[var(--border-strong)] bg-[var(--bg-base)] p-0.5"
            >
              <button
                ref={steerTabRef}
                id="setup-mode-tab-steer"
                type="button"
                role="tab"
                tabIndex={mode === 'steer' ? 0 : -1}
                aria-selected={mode === 'steer'}
                aria-controls="setup-mode-panel"
                onClick={() => handleModeSwitch('steer')}
                className={`min-h-[34px] px-3 py-1.5 text-[12px] font-medium transition-[background-color,color] duration-150 ${
                  mode === 'steer'
                    ? 'bg-[#2e689b] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                掌舵模式
              </button>
              <button
                ref={destinyTabRef}
                id="setup-mode-tab-destiny"
                type="button"
                role="tab"
                tabIndex={mode === 'destiny' ? 0 : -1}
                aria-selected={mode === 'destiny'}
                aria-controls="setup-mode-panel"
                onClick={() => handleModeSwitch('destiny')}
                className={`min-h-[34px] px-3 py-1.5 text-[12px] font-medium transition-[background-color,color] duration-150 ${
                  mode === 'destiny'
                    ? 'bg-[var(--accent-gold)] font-semibold text-[#12161b]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                天命转盘模式
              </button>
            </div>
          </div>

          <div
            id="setup-mode-panel"
            role="tabpanel"
            aria-labelledby={mode === 'steer' ? 'setup-mode-tab-steer' : 'setup-mode-tab-destiny'}
          >
          {mode === 'steer' ? (
            <form onSubmit={handleSteerSubmit} noValidate className="divide-y divide-[var(--border-subtle)]">
              {/* 1. Identity & Region/Country */}
              <section className="space-y-4 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    1. 身份档案与国籍
                  </h2>
                  <span className="font-num text-[11px] text-[var(--text-secondary)]">
                    4 赛区 / 35 精选国家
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
                        placeholder="输入游戏 ID，如 ZywOo、donk…"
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
                        <span>随机 ID</span>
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
                      真实姓名（选填，将印制在 TOP 20 海报副标题）
                    </label>
                    <input
                      id="setup-real-name"
                      name="realName"
                      type="text"
                      maxLength={32}
                      autoComplete="off"
                      value={realName}
                      onChange={(e) => setRealName(e.target.value)}
                      placeholder="例如 Mathieu Herbaut、陈一凡…"
                      className="mt-1 h-9 w-full border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/80"
                    />
                  </div>
                </div>

                {/* 4-region -> 35-country linked selector */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      所属赛区与国籍（决定初始本土青训池与留洋语言关）
                    </span>
                    <span className="font-num text-[11px] text-[var(--text-secondary)]">
                      当前: [{countryCode}]
                    </span>
                  </div>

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

              {/* 2. Dual T/CT Roles & Standalone IGL */}
              <section className="space-y-3.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    2. 攻防双位置 (T / CT) 与指挥
                  </h2>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    生涯中后期仍可通过老兵转型调整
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
                              系数 {role.ratingBias.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* CT-Side 4 options */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-semibold text-[var(--accent-blue)]">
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
                              系数 {role.ratingBias.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Standalone IGL toggle */}
                <label className="flex items-start gap-2.5 border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2.5 transition-[border-color,background-color] duration-150 hover:border-[var(--border-strong)]">
                  <input
                    type="checkbox"
                    name="isIGL"
                    checked={isIGL}
                    onChange={(e) => {
                      setIsIGL(e.target.checked);
                      playMechanicalTick(muted);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        兼任队内指挥 (<span translate="no">IGL</span>)
                      </span>
                      <span className="font-num border border-[var(--border-strong)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]">
                        Rating {Math.round(IGL_MODIFIER.ratingDebuffRange[0] * 100)}% ~{' '}
                        {Math.round(IGL_MODIFIER.ratingDebuffRange[1] * 100)}% / 寿命 +
                        {IGL_MODIFIER.retirementGraceYears} 年
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      牺牲部分个人面板数据，将思路、沟通与心态转化为全队战力上限，并解锁顶级决赛“战术洞察”胜率加成。
                    </p>
                  </div>
                </label>
              </section>

              {/* 3. Debut Era (3 pick 1) */}
              <section className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      3. 出道年代（3 选 1）
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      涵盖自由时代、席位制时代与 VRS 开放时代，时间线推进上限为 2027 年底
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRerollYears}
                    className="shrink-0 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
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
                        <div className="mt-2 space-y-0.5">
                          <p className="text-[12px] font-medium text-[var(--text-primary)]">
                            {era ? INVITE_RULE_LABELS[era.inviteRule] : '史实赛历'}
                          </p>
                          <p className="font-num text-[11px] text-[var(--text-secondary)]">
                            当年 {era?.schedule.length ?? 0} 站核心赛事
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 4. Talent 10-pull pick 3 */}
              <section ref={talentSectionRef} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      4. 开局天赋（十连抽选 3）
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      互斥词条不可同时生效，暗金细框为最高稀有度 SSR
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-num border border-[var(--border-strong)] bg-[var(--bg-base)] px-2 py-1 text-[11px] text-[var(--text-primary)]">
                      已选 {selectedTalentIds.length}/{MAX_SELECTED_TALENTS}
                    </span>
                    <button
                      type="button"
                      onClick={handleRerollTalents}
                      className="border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
                    >
                      重新十连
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
                            {selected ? '已选' : isExcluded ? '互斥锁定' : reachedMax ? '已满' : ''}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">{talent.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 5. 60-Point 6-Attribute Allocation */}
              <section ref={attrSectionRef} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      5. 初始六维自由分配（共 {SETUP_POINT_BUDGET} 点）
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      基础底分 <span className="font-num">{BASE_ATTRIBUTE_DISPLAY}</span>，单项最多追加{' '}
                      <span className="font-num">+{MAX_SINGLE_ALLOCATION}</span> 点（雷达图以{' '}
                      <span className="font-num">1.0-10.0</span> 刻度呈现）
                    </p>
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
                      按位置配点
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
                      均衡 10 点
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
                <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    name="consentWorldlineUpload"
                    checked={consentWorldlineUpload}
                    onChange={(e) => setConsentWorldlineUpload(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
                  />
                  <span>
                    <strong className="font-medium text-[var(--text-primary)]">
                      匿名上传全服世界线成就
                    </strong>
                    <span className="block text-[11px] text-[var(--text-secondary)]">
                      无账号登录，不采集任何个人或设备信息，仅在生涯结束时匿名汇总世界线成就达成次数。
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  className="h-10 shrink-0 border border-[var(--accent-blue)] bg-[#2e689b] px-5 text-[13px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
                >
                  进入职业赛场
                </button>
              </div>
            </form>
          ) : (
            /* Destiny Roulette Mode */
            <div className="space-y-4 p-4">
              <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    天命转盘模式：全自动随机开局
                  </h2>
                  <span className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] text-[var(--accent-gold)]">
                    ZERO-INPUT AUTO
                  </span>
                </div>
                <p className="mt-2.5 text-[13px] text-[var(--text-secondary)]">
                  跳过繁琐构筑，一键启动物理滚动转盘，按动态概率依次决定你的游戏 ID、赛区国籍、攻防双位置与指挥身份、出道年代、3 个兼容天赋及 60 点六维分布，并自动推演全程职业生涯。
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
                  {[
                    ['01', '随机职业 ID 与国籍'],
                    ['02', 'T/CT 位置与 IGL 判定'],
                    ['03', '2014-2025 随机出道'],
                    ['04', '3 项无冲突开局天赋'],
                    ['05', '按位置加权 60 点六维'],
                    ['06', '决赛与转会全自动推演'],
                  ].map(([idx, desc]) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1.5"
                    >
                      <span className="font-num text-[11px] font-semibold text-[var(--accent-gold)]">
                        {idx}
                      </span>
                      <span className="truncate text-[var(--text-primary)]">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              {destinyPreview ? (
                <DestinyRoulette
                  preview={destinyPreview}
                  muted={muted}
                  onComplete={handleCompleteDestiny}
                />
              ) : (
                <div className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex flex-col gap-2.5">
                    <label className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        name="skipAnimations"
                        checked={skipAnimations}
                        onChange={toggleSkipAnimations}
                        className="h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
                      />
                      <span>跳过开局转盘动画，一键直接进入生涯界面</span>
                    </label>

                    <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        name="consentWorldlineUploadDestiny"
                        checked={consentWorldlineUpload}
                        onChange={(e) => setConsentWorldlineUpload(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
                      />
                      <span>
                        <strong className="font-medium text-[var(--text-primary)]">
                          匿名上传全服世界线成就
                        </strong>
                        <span className="block text-[11px] text-[var(--text-secondary)]">
                          无账号登录，不采集个人或设备信息，仅匿名累计世界线成就达成次数。
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleLaunchDestiny}
                      className="h-10 border border-[var(--accent-blue)] bg-[#2e689b] px-5 text-[13px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
                    >
                      {skipAnimations ? '一键随机并立即开局' : '启动天命转盘'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </div>

        {/* Right Auxiliary Panel: Global Worldline Statistics */}
        <aside
          aria-label="全服世界线统计"
          className="min-w-0 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:sticky lg:top-14"
        >
          <WorldlineStatsContent stats={worldlineStats} compact />
        </aside>
      </div>
    </main>
  );
}
