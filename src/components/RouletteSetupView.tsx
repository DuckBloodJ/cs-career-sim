import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { CT_ROLES, T_ROLES } from '../data';
import { useCareerStore } from '../store';
import type { TalentConfig } from '../types';
import { playLaunchConfirm, playMechanicalTick, playReelLock } from '../utils/sound';
import { CountryFlag } from './CountryFlag';
import { MechanicalReelTrack, type ReelPhase } from './MechanicalReel';
import { TeamLogo } from './TeamLogo';
import {
  ATTRIBUTE_META,
  GAME_VERSION_LABELS,
  INVITE_RULE_LABELS,
  ROULETTE_SLOT_LABELS,
  buildRouletteReels,
  generateSessionSeed,
  prepareDestinyRoll,
  type DestinyRollPreview,
} from './setupHelpers';

export type RouletteSetupPhase = 'idle' | 'spinning' | 'locked';

interface RouletteSetupViewProps {
  onBack?: () => void;
  onSwitchToSteer?: () => void;
  initialPreview?: DestinyRollPreview | null;
  initialPhase?: RouletteSetupPhase;
}

const ROW_HEIGHT = 38;
const STEP_STAGGER_MS = 260;
const SPIN_DURATION_MS = 760;

const RARITY_BADGE: Record<TalentConfig['rarity'], string> = {
  SSR: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  SR: 'border-[var(--accent-blue)] text-[#6ca6d9]',
  R: 'border-[var(--border-strong)] text-[var(--text-primary)]',
  N: 'border-[var(--border-subtle)] text-[var(--text-secondary)]',
};

export function RouletteSetupView({
  onBack,
  onSwitchToSteer,
  initialPreview = null,
  initialPhase = 'idle',
}: RouletteSetupViewProps) {
  const shouldReduceMotion = useReducedMotion();
  const startCareer = useCareerStore((s) => s.startCareer);
  const muted = useCareerStore((s) => s.muted);
  const consentWorldlineUpload = useCareerStore((s) => s.consentWorldlineUpload);
  const setConsentWorldlineUpload = useCareerStore((s) => s.setConsentWorldlineUpload);

  const [preview, setPreview] = useState<DestinyRollPreview | null>(initialPreview);
  const [phase, setPhase] = useState<RouletteSetupPhase>(initialPhase);
  const [lockedCount, setLockedCount] = useState<number>(
    initialPhase === 'locked' ? ROULETTE_SLOT_LABELS.length : 0,
  );
  const mutedRef = useRef(muted);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  const reels = useMemo(() => (preview ? buildRouletteReels(preview) : null), [preview]);

  useEffect(() => {
    clearTimers();
    if (phase !== 'spinning' || !reels) return;

    if (shouldReduceMotion) {
      setLockedCount(reels.length);
      setPhase('locked');
      playReelLock(mutedRef.current);
      return;
    }

    setLockedCount(0);

    for (let tick = 0; tick < 8; tick += 1) {
      timersRef.current.push(
        window.setTimeout(() => {
          playMechanicalTick(mutedRef.current);
        }, 80 + tick * (115 + tick * 14)),
      );
    }

    for (let idx = 0; idx < reels.length; idx += 1) {
      const lockAtMs = idx * STEP_STAGGER_MS + SPIN_DURATION_MS;
      timersRef.current.push(
        window.setTimeout(() => {
          setLockedCount(idx + 1);
          playReelLock(mutedRef.current);
          if (idx === reels.length - 1) {
            setPhase('locked');
          }
        }, lockAtMs),
      );
    }

    return clearTimers;
  }, [phase, preview?.seed, reels, shouldReduceMotion]);

  const handleStartSpin = () => {
    clearTimers();
    const nextPreview = prepareDestinyRoll(generateSessionSeed());
    setPreview(nextPreview);
    if (shouldReduceMotion) {
      setLockedCount(ROULETTE_SLOT_LABELS.length);
      setPhase('locked');
      playReelLock(muted);
      return;
    }
    setLockedCount(0);
    setPhase('spinning');
    playMechanicalTick(muted);
  };

  const handleSkipAnimation = () => {
    clearTimers();
    setLockedCount(ROULETTE_SLOT_LABELS.length);
    setPhase('locked');
    playReelLock(muted);
  };

  const handleEnterCareer = () => {
    if (!preview || phase !== 'locked') return;
    playLaunchConfirm(muted);
    startCareer({ mode: 'destiny', seed: preview.seed });
  };

  const tRoleName = preview
    ? (T_ROLES.find((r) => r.id === preview.player.tRole)?.displayName ?? preview.player.tRole)
    : '';
  const ctRoleName = preview
    ? (CT_ROLES.find((r) => r.id === preview.player.ctRole)?.displayName ?? preview.player.ctRole)
    : '';

  return (
    <main id="main-content" className="mx-auto max-w-[920px] px-3 py-4 sm:px-4 sm:py-5">
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        {/* Compact Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="text-[20px] font-bold leading-tight text-[var(--text-primary)] [text-wrap:balance]">
              天命转盘
            </h1>
            <span
              translate="no"
              className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
            >
              ROULETTE
            </span>
            <span
              aria-live="polite"
              className="font-num border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]"
            >
              {phase === 'idle'
                ? '待启动'
                : phase === 'spinning'
                  ? `锁定中 ${lockedCount}/${ROULETTE_SLOT_LABELS.length}`
                  : '已锁定'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {onSwitchToSteer ? (
              <button
                type="button"
                onClick={() => {
                  clearTimers();
                  playMechanicalTick(muted);
                  onSwitchToSteer();
                }}
                className="h-9 border border-[var(--accent-blue)]/70 bg-[var(--bg-base)] px-2.5 text-[12px] font-medium text-[#6ca6d9] transition-[transform,border-color,background-color] duration-150 hover:border-[var(--accent-blue)] hover:bg-[var(--bg-panel)] active:scale-[0.97] sm:h-8"
              >
                切换掌舵模式
              </button>
            ) : null}
            {onBack ? (
              <button
                type="button"
                onClick={() => {
                  clearTimers();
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

        {/* 6-Slot Mechanical Deceleration Reel Cabinet */}
        <section aria-label="开局命运滚轮" className="p-4">
          <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-strong)] bg-[var(--bg-base)]">
            {ROULETTE_SLOT_LABELS.map((slotMeta, idx) => {
              const reel = reels?.[idx];
              const isRowLocked = phase === 'locked' || (phase === 'spinning' && idx < lockedCount);
              const rowPhase: ReelPhase =
                phase === 'idle' ? 'idle' : isRowLocked ? 'locked' : 'spinning';
              const trackItems = reel ? [...reel.decoys, reel.finalText] : [];

              return (
                <div
                  key={slotMeta.id}
                  data-reel-slot={slotMeta.id}
                  data-reel-state={rowPhase}
                  className="grid grid-cols-[118px_minmax(0,1fr)_52px] items-center gap-2.5 px-3 py-2 sm:grid-cols-[148px_minmax(0,1fr)_58px]"
                >
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                    {slotMeta.label}
                  </span>

                  <MechanicalReelTrack
                    items={trackItems}
                    finalText={reel?.finalText ?? '--'}
                    rowHeight={ROW_HEIGHT}
                    phase={rowPhase}
                    durationMs={SPIN_DURATION_MS}
                    delayMs={idx * STEP_STAGGER_MS}
                    accent={reel?.accent ?? 'default'}
                    placeholder="等待抽取"
                    spinKey={`${preview?.seed ?? 0}_${slotMeta.id}`}
                  />

                  <span
                    translate="no"
                    className={`font-num text-right text-[11px] font-semibold ${
                      rowPhase === 'locked'
                        ? 'text-[var(--accent-green)]'
                        : rowPhase === 'spinning'
                          ? 'text-[var(--accent-gold)]'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {rowPhase === 'locked' ? 'LOCK' : rowPhase === 'spinning' ? 'ROLL' : 'WAIT'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Stage 3: Locked Result Dossier Showcase (dwells until manual confirm) */}
        {phase === 'locked' && preview ? (
          <section
            data-testid="roulette-result-dossier"
            aria-label="已锁定开局档案"
            className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-base)]/60 p-4"
          >
            {/* Player Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--accent-gold)] bg-[var(--bg-panel)] px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <CountryFlag code={preview.player.countryCode} size="md" label={preview.countryName} />
                <span className="text-[20px] font-bold text-[var(--text-primary)]">
                  {preview.player.id}
                </span>
                <span className="font-num text-[12px] text-[var(--text-secondary)]">
                  {preview.player.age} 岁 · {preview.countryName}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-num border border-[var(--accent-gold)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]">
                  {preview.player.debutYear} {GAME_VERSION_LABELS[preview.gameVersion]}
                </span>
                <span className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[12px] font-semibold text-[var(--text-primary)]">
                  <TeamLogo
                    teamId={preview.teamId}
                    shortName={preview.teamShortName}
                    teamName={preview.teamName}
                    size="xs"
                  />
                  <span>{preview.teamName}</span>
                </span>
                <span className="border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  {INVITE_RULE_LABELS[preview.inviteRule]}
                </span>
              </div>
            </div>

            {/* Roles + Talents + 6-Attributes Grid */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    攻防定位与天赋
                  </span>
                  <span className="font-num text-[11px] text-[var(--text-secondary)]">
                    <span translate="no">T</span> {tRoleName} / <span translate="no">CT</span>{' '}
                    {ctRoleName}
                    {preview.player.isIGL ? (
                      <>
                        {' '}
                        / <span translate="no">IGL</span>
                      </>
                    ) : null}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {preview.talents.map((talent) => (
                    <div
                      key={talent.id}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          translate="no"
                          className={`font-num shrink-0 border px-1 py-0.5 text-[11px] font-semibold leading-none ${RARITY_BADGE[talent.rarity]}`}
                        >
                          {talent.rarity}
                        </span>
                        <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                          {talent.name}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{talent.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    初始六维面板
                  </span>
                  <span className="font-num text-[11px] text-[var(--text-secondary)]">1.0–10.0</span>
                </div>

                <div className="space-y-2">
                  {ATTRIBUTE_META.map((meta) => {
                    const raw = preview.player.attributes[meta.key];
                    const scale = (raw / 10).toFixed(1);
                    const ratio = Math.min(1, Math.max(0, raw / 100));
                    return (
                      <div
                        key={meta.key}
                        className="grid grid-cols-[72px_minmax(0,1fr)_36px] items-center gap-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            translate="no"
                            className="font-num text-[11px] font-semibold text-[var(--text-secondary)]"
                          >
                            {meta.code}
                          </span>
                          <span className="text-[12px] text-[var(--text-primary)]">{meta.label}</span>
                        </div>
                        <div className="h-2 overflow-hidden bg-[var(--bg-base)]">
                          <div
                            style={{ transform: `scaleX(${ratio})` }}
                            className="h-full w-full origin-left bg-[var(--accent-gold)]"
                          />
                        </div>
                        <span className="font-num text-right text-[12px] font-semibold text-[var(--text-primary)]">
                          {scale}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Action Footer */}
        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
            <input
              type="checkbox"
              name="consentWorldlineUploadDestiny"
              checked={consentWorldlineUpload}
              onChange={(e) => setConsentWorldlineUpload(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[var(--accent-blue)]"
            />
            <span>匿名上传世界线成就</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {phase === 'idle' ? (
              <button
                type="button"
                data-testid="start-roulette-btn"
                onClick={handleStartSpin}
                className="h-10 border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-5 text-[13px] font-semibold text-[#12161b] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97]"
              >
                启动命运转盘
              </button>
            ) : phase === 'spinning' ? (
              <button
                type="button"
                data-testid="skip-roulette-btn"
                onClick={handleSkipAnimation}
                className="h-10 border border-[var(--accent-gold)] bg-[var(--bg-panel)] px-4 text-[13px] font-medium text-[var(--accent-gold)] transition-[transform,background-color] duration-150 hover:bg-[var(--bg-base)] active:scale-[0.97]"
              >
                跳过动画
              </button>
            ) : (
              <button
                type="button"
                data-testid="enter-career-btn"
                onClick={handleEnterCareer}
                className="h-10 border border-[var(--accent-blue)] bg-[#2e689b] px-5 text-[13px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
              >
                进入职业赛场
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
