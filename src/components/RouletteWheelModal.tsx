import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { playMechanicalTick, playReelLock } from '../utils/sound';
import { MechanicalReelTrack } from './MechanicalReel';
import type { DestinyTurnHighlight } from './CareerView/careerHelpers';

interface RouletteWheelModalProps {
  highlight: DestinyTurnHighlight;
  muted: boolean;
  autoAdvance?: boolean;
  initialPhase?: 'spinning' | 'locked';
  onDismiss: () => void;
}

const WHEEL_ROW_HEIGHT = 46;
const WHEEL_SPIN_MS = 920;
const AUTO_ADVANCE_HOLD_MS = 850;

function buildWheelTrack(highlight: DestinyTurnHighlight): string[] {
  const pool = highlight.decoys.filter((item) => item.trim().length > 0);
  const decoys: string[] = [];
  const targetDecoyCount = 11;

  if (pool.length === 0) {
    return [highlight.finalText];
  }

  for (let i = 0; i < targetDecoyCount; i += 1) {
    const candidate = pool[i % pool.length]!;
    if (decoys.length > 0 && decoys[decoys.length - 1] === candidate && pool.length > 1) {
      decoys.push(pool[(i + 1) % pool.length]!);
    } else {
      decoys.push(candidate);
    }
  }

  if (decoys[decoys.length - 1] === highlight.finalText && pool.length > 1) {
    const alt = pool.find((item) => item !== highlight.finalText);
    if (alt) decoys[decoys.length - 1] = alt;
  }

  return [...decoys, highlight.finalText];
}

export function RouletteWheelModal({
  highlight,
  muted,
  autoAdvance = false,
  initialPhase,
  onDismiss,
}: RouletteWheelModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const resolvedInitial: 'spinning' | 'locked' =
    initialPhase ?? (shouldReduceMotion ? 'locked' : 'spinning');
  const [phase, setPhase] = useState<'spinning' | 'locked'>(resolvedInitial);

  const actionBtnRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const phaseRef = useRef(phase);
  const mutedRef = useRef(muted);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mutedRef.current = muted;
    onDismissRef.current = onDismiss;
  }, [muted, onDismiss]);

  const trackItems = useMemo(() => buildWheelTrack(highlight), [highlight]);

  // Spin deceleration timer & ticks
  useEffect(() => {
    if (phase !== 'spinning') return;

    if (shouldReduceMotion) {
      setPhase('locked');
      playReelLock(mutedRef.current);
      return;
    }

    const timers: number[] = [];
    const tickSchedule = [70, 160, 275, 420, 600, 770];
    for (const ms of tickSchedule) {
      timers.push(
        window.setTimeout(() => {
          playMechanicalTick(mutedRef.current);
        }, ms),
      );
    }

    timers.push(
      window.setTimeout(() => {
        setPhase('locked');
        playReelLock(mutedRef.current);
      }, WHEEL_SPIN_MS),
    );

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [highlight.id, phase, shouldReduceMotion]);

  // Auto-advance smoothly after holding the locked result when autoPlay is enabled
  useEffect(() => {
    if (phase !== 'locked' || !autoAdvance) return;
    const holdTimer = window.setTimeout(() => {
      onDismissRef.current();
    }, AUTO_ADVANCE_HOLD_MS);
    return () => window.clearTimeout(holdTimer);
  }, [autoAdvance, highlight.id, phase]);

  // Keyboard & mount-scoped focus restoration
  useEffect(() => {
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    actionBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (phaseRef.current === 'spinning') {
          setPhase('locked');
          playReelLock(mutedRef.current);
        } else {
          onDismissRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previouslyFocusedRef.current?.isConnected) {
        previouslyFocusedRef.current.focus();
      }
    };
  }, [highlight.id]);

  // Keep modal primary action focused when button swaps from Skip -> Continue
  useEffect(() => {
    if (phase === 'locked') {
      actionBtnRef.current?.focus();
    }
  }, [phase]);

  const isBlue = highlight.accent === 'blue';
  const frameBorderClass = isBlue ? 'border-[var(--accent-blue)]' : 'border-[var(--accent-gold)]';
  const accentTextClass = isBlue ? 'text-[#6ca6d9]' : 'text-[var(--accent-gold)]';
  const totalWeight = highlight.options.reduce((sum, opt) => sum + (opt.weight ?? 0), 0);

  const handleSkip = () => {
    setPhase('locked');
    playReelLock(muted);
  };

  const handleConfirm = () => {
    playMechanicalTick(muted);
    onDismiss();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && phase === 'locked') {
          onDismiss();
        }
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="roulette-wheel-heading"
        data-testid="roulette-wheel-modal"
        data-wheel-accent={highlight.accent}
        data-wheel-kind={highlight.kind}
        data-wheel-phase={phase}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        style={{ transformOrigin: 'center' }}
        className={`flex max-h-[85vh] w-full max-w-lg flex-col border ${frameBorderClass} bg-[var(--bg-panel)]`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              translate="no"
              className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${frameBorderClass} ${accentTextClass}`}
            >
              {highlight.tag}
            </span>
            <h2
              id="roulette-wheel-heading"
              className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {highlight.label}
            </h2>
          </div>
          <span
            translate="no"
            aria-live="polite"
            className={`font-num shrink-0 text-[11px] font-semibold ${
              phase === 'locked' ? 'text-[var(--accent-green)]' : accentTextClass
            }`}
          >
            {phase === 'locked' ? 'LOCKED' : 'SPINNING'}
          </span>
        </div>

        {/* Body */}
        <div className="overscroll-contain space-y-4 overflow-y-auto p-4">
          {highlight.prompt ? (
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {highlight.prompt}
            </p>
          ) : null}

          {/* Main Mechanical Deceleration Reel */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>命运结果</span>
              <span className="font-num">{phase === 'locked' ? '已锁定' : '减速抽取中…'}</span>
            </div>
            <MechanicalReelTrack
              items={trackItems}
              finalText={highlight.finalText}
              rowHeight={WHEEL_ROW_HEIGHT}
              phase={phase}
              durationMs={WHEEL_SPIN_MS}
              accent={highlight.accent}
              spinKey={highlight.id}
              textSizeClass="text-[15px]"
            />
          </div>

          {/* Candidate Options Pool */}
          {highlight.options.length > 0 ? (
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[var(--text-secondary)]">候选分支</span>
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-base)]">
                {highlight.options.map((opt, idx) => {
                  const isWinner = phase === 'locked' && opt.isSelected;
                  const pct =
                    totalWeight > 0 && opt.weight !== undefined
                      ? `${Math.round((opt.weight / totalWeight) * 100)}%`
                      : null;
                  return (
                    <div
                      key={`${highlight.id}_opt_${idx}`}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-[12px] transition-[background-color,color] duration-150 ${
                        isWinner
                          ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 border ${
                            isWinner
                              ? isBlue
                                ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]'
                                : 'border-[var(--accent-gold)] bg-[var(--accent-gold)]'
                              : 'border-[var(--border-strong)] bg-transparent'
                          }`}
                        />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      {pct ? (
                        <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                          {pct}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          {phase === 'spinning' ? (
            <button
              ref={actionBtnRef}
              type="button"
              data-testid="wheel-skip-btn"
              onClick={handleSkip}
              className="h-9 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3.5 text-[12px] font-medium text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-gold)] active:scale-[0.97]"
            >
              跳过动画
            </button>
          ) : (
            <button
              ref={actionBtnRef}
              type="button"
              data-testid="wheel-confirm-btn"
              onClick={handleConfirm}
              className="h-9 border border-[var(--accent-blue)] bg-[#2e689b] px-4 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
            >
              继续生涯
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
