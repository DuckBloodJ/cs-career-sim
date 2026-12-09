import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { HltvTop20PosterData } from '../../types';

interface Top20QuickModalProps {
  poster: HltvTop20PosterData;
  onDismiss: () => void;
}

/**
 * Interim HLTV TOP 20 award dialog for Phase 7 flow continuity.
 * Phase 9 replaces this modal with the full black-gold canvas-design Top20PosterModal & PNG export.
 */
export function Top20QuickModal({ poster, onDismiss }: Top20QuickModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const continueBtnRef = useRef<HTMLButtonElement>(null);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    continueBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismissRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  const ratingStat = poster.personalStats.find((s) => s.key === 'rating');
  const adrStat = poster.personalStats.find((s) => s.key === 'adr');
  const kastStat = poster.personalStats.find((s) => s.key === 'kast');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="top20-quick-heading"
        data-testid="top20-quick-modal"
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        style={{ transformOrigin: 'center' }}
        className="max-h-[85vh] w-full max-w-lg overscroll-contain overflow-y-auto border border-[var(--accent-gold)] bg-[#0c0d0f] p-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--accent-gold)]/35 pb-3">
          <div className="min-w-0">
            <p
              translate="no"
              className="font-num text-[11px] font-semibold tracking-wider text-[var(--accent-gold)]"
            >
              HLTV TOP 20 PLAYERS OF {poster.year}
            </p>
            <h2
              id="top20-quick-heading"
              className="mt-1 truncate text-[20px] font-semibold text-[#e5c97b]"
            >
              {poster.playerId}
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              <span translate="no" className="font-num mr-1.5">
                [{poster.countryCode}]
              </span>
              {poster.teamName} · <span className="font-num">{poster.age}</span> 岁
            </p>
          </div>
          <div className="text-right">
            <span className="font-num block text-[28px] font-bold leading-none text-[#e5c97b]">
              #{poster.rank}
            </span>
            <span className="font-num mt-1 block text-[11px] text-[var(--text-secondary)]">
              SCORE {poster.annualScore.toFixed(1)}
            </span>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 border-b border-[var(--border-subtle)] pb-4 text-center">
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5">
            <dt className="text-[11px] text-[var(--text-secondary)]">Rating</dt>
            <dd className="font-num mt-0.5 text-[15px] font-semibold text-[#e5c97b]">
              {ratingStat?.formattedValue ?? '--'}
            </dd>
          </div>
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5">
            <dt className="text-[11px] text-[var(--text-secondary)]">ADR</dt>
            <dd className="font-num mt-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
              {adrStat?.formattedValue ?? '--'}
            </dd>
          </div>
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5">
            <dt className="text-[11px] text-[var(--text-secondary)]">KAST</dt>
            <dd className="font-num mt-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
              {kastStat?.formattedValue ?? '--'}
            </dd>
          </div>
        </dl>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
          <span className="font-num">
            MVP {poster.mvpAwards.length} / EVP {poster.evpAwards.length}
          </span>
          <button
            ref={continueBtnRef}
            type="button"
            onClick={onDismiss}
            className="h-9 border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-4 text-[12px] font-semibold text-[#12161b] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97]"
          >
            继续下一赛季
          </button>
        </div>
      </motion.div>
    </div>
  );
}
