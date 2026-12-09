import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'framer-motion';
import { type CareerStore, useCareerStore } from '../../store';
import { playMechanicalTick, playTeletypePrint } from '../../utils/sound';
import { DecisionModal } from './DecisionModal';
import { LogStream } from './LogStream';
import { PlayerSidebar } from './PlayerSidebar';
import { RouletteWheelModal } from '../RouletteWheelModal';
import { Top20PosterModal } from '../Top20PosterModal';
import {
  type AutoPlayMode,
  type DestinyTurnHighlight,
  extractDestinyHighlight,
  getAutoPlayDelayMs,
  getAutoPlayMode,
  getNextNodePreview,
} from './careerHelpers';

interface CareerViewProps {
  store?: CareerStore;
}

const PREVIEW_TAG_CLASS: Record<'gold' | 'blue' | 'muted' | 'red', string> = {
  gold: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  blue: 'border-[var(--accent-blue)] text-[#6ca6d9]',
  muted: 'border-[var(--border-strong)] text-[var(--text-secondary)]',
  red: 'border-[var(--accent-red)] text-[#e07070]',
};

export function CareerView({ store = useCareerStore }: CareerViewProps) {
  const {
    view,
    career,
    logsByYear,
    yearsVisited,
    selectedYear,
    hltvHistory,
    activeTop20Modal,
    autoPlay,
    playbackSpeed,
    skipAnimations,
    muted,
    advanceStep,
    selectYear,
    dismissTop20Modal,
    setAutoPlay,
    setPlaybackSpeed,
    toggleSkipAnimations,
  } = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  const [destinyHighlight, setDestinyHighlight] = useState<DestinyTurnHighlight | null>(null);
  const yearTabRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const stepAndAnnotate = useCallback(
    (choiceId?: string) => {
      const prevCareer = store.getState().career;
      if (!prevCareer) return null;

      const result = advanceStep(choiceId ? { decisionChoiceId: choiceId } : undefined);
      if (!result) return null;

      const isSkip = store.getState().skipAnimations;
      const isMuted = store.getState().muted;

      const highlight = extractDestinyHighlight(prevCareer, result);
      if (highlight && !isSkip) {
        setDestinyHighlight(highlight);
      } else {
        setDestinyHighlight(null);
        if (!isSkip) {
          playTeletypePrint(isMuted);
        }
      }
      return result;
    },
    [advanceStep, store],
  );

  // Auto-play progression loop (pauses on decisions, roulette wheel, Top20 modal, view transitions, or hidden tab)
  useEffect(() => {
    if (
      !autoPlay ||
      view !== 'career' ||
      !career ||
      career.status !== 'active' ||
      career.pendingDecision !== null ||
      destinyHighlight !== null ||
      activeTop20Modal !== null
    ) {
      return;
    }

    const delayMs = getAutoPlayDelayMs(playbackSpeed, skipAnimations);
    const timer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      stepAndAnnotate();
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    autoPlay,
    view,
    career,
    destinyHighlight,
    activeTop20Modal,
    skipAnimations,
    playbackSpeed,
    stepAndAnnotate,
  ]);

  // Resume auto-play seamlessly when user returns to tab
  useEffect(() => {
    if (!autoPlay || destinyHighlight !== null || typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.hidden) return;
      const s = store.getState();
      if (
        s.autoPlay &&
        s.view === 'career' &&
        s.career?.status === 'active' &&
        s.career.pendingDecision === null &&
        s.activeTop20Modal === null
      ) {
        stepAndAnnotate();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [autoPlay, destinyHighlight, stepAndAnnotate, store]);

  const handleSelectAutoPlayMode = (mode: AutoPlayMode) => {
    if (mode === getAutoPlayMode(autoPlay, playbackSpeed)) return;
    if (mode === 'paused') {
      setAutoPlay(false);
    } else if (mode === '1x') {
      setPlaybackSpeed(1);
      setAutoPlay(true);
    } else {
      setPlaybackSpeed(2);
      setAutoPlay(true);
    }
    playMechanicalTick(muted);
  };

  const handleToggleSkip = () => {
    if (!skipAnimations) {
      setDestinyHighlight(null);
    }
    toggleSkipAnimations();
    playMechanicalTick(muted);
  };

  const handleSelectDecision = (choiceId: string) => {
    playMechanicalTick(muted);
    stepAndAnnotate(choiceId);
  };

  const handleDismissTop20 = useCallback(() => {
    playMechanicalTick(muted);
    dismissTop20Modal();
  }, [dismissTop20Modal, muted]);

  if (!career) {
    return null;
  }

  const currentYear = career.currentDate.year;
  const activeYear = selectedYear ?? currentYear;
  const activeLogs = logsByYear[activeYear] ?? [];
  const isViewingPastYear = activeYear !== currentYear;
  const nextPreview = getNextNodePreview(career);
  const activeAutoPlayMode = getAutoPlayMode(autoPlay, playbackSpeed);
  const canStep =
    career.status === 'active' &&
    career.pendingDecision === null &&
    destinyHighlight === null &&
    activeTop20Modal === null;

  const switchYearTab = (year: number, moveFocus = false) => {
    if (year === activeYear) return;
    selectYear(year);
    playMechanicalTick(muted);
    if (moveFocus) {
      yearTabRefs.current[year]?.focus();
    }
  };

  const handleYearKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = yearsVisited.indexOf(activeYear);
    if (idx === -1) return;

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prevYear = yearsVisited[idx > 0 ? idx - 1 : yearsVisited.length - 1];
      if (prevYear !== undefined) switchYearTab(prevYear, true);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      const nextYear = yearsVisited[idx < yearsVisited.length - 1 ? idx + 1 : 0];
      if (nextYear !== undefined) switchYearTab(nextYear, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const firstYear = yearsVisited[0];
      if (firstYear !== undefined) switchYearTab(firstYear, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      const lastYear = yearsVisited[yearsVisited.length - 1];
      if (lastYear !== undefined) switchYearTab(lastYear, true);
    }
  };

  return (
    <>
      <main id="main-content" className="mx-auto max-w-[1200px] px-3 py-4 sm:px-4 sm:py-5">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Left Fixed 300px HLTV Player Dossier */}
          <PlayerSidebar career={career} hltvHistory={hltvHistory} />

          {/* Right Main Stage: Year Nav + Control Bar + Teletype Log Stream */}
          <div className="min-w-0 space-y-3">
            {/* Top Horizontal Year Review Navigation */}
            <nav
              aria-label="生涯年份回看导航"
              className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
            >
              <div
                role="tablist"
                aria-label="历年战报年份切换"
                onKeyDown={handleYearKeyDown}
                className="flex items-stretch overflow-x-auto"
              >
                {yearsVisited.map((yr) => {
                  const isSelected = yr === activeYear;
                  const isCurrent = yr === currentYear;
                  const yearCount = logsByYear[yr]?.length ?? 0;

                  return (
                    <button
                      key={yr}
                      ref={(el) => {
                        yearTabRefs.current[yr] = el;
                      }}
                      id={`career-year-tab-${yr}`}
                      type="button"
                      role="tab"
                      tabIndex={isSelected ? 0 : -1}
                      aria-selected={isSelected}
                      aria-controls="career-year-log-panel"
                      data-year-tab={yr}
                      data-current-year={isCurrent ? 'true' : 'false'}
                      onClick={() => switchYearTab(yr)}
                      className={`font-num relative flex min-h-[40px] shrink-0 items-center gap-1.5 border-r border-[var(--border-subtle)] px-3.5 py-2 text-[13px] transition-[background-color,color] duration-150 ${
                        isSelected
                          ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                          : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                      } ${
                        isCurrent
                          ? 'border-b-2 border-b-[var(--accent-blue)]'
                          : 'border-b-2 border-b-transparent'
                      }`}
                    >
                      <span>{yr}</span>
                      <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                        ({yearCount})
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Control Strip: Next Stop Preview + Progression Switches */}
            <section
              aria-label="生涯推进控制台"
              className="flex flex-col gap-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1" aria-live="polite">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    下一站预告
                  </span>
                  <span
                    translate="no"
                    className={`font-num border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${PREVIEW_TAG_CLASS[nextPreview.accent]}`}
                  >
                    {nextPreview.tag}
                  </span>
                </div>
                <p className="mt-1 truncate text-[15px] font-semibold text-[var(--text-primary)]">
                  {nextPreview.title}
                </p>
                <p className="font-num mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                  {nextPreview.detail}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                <button
                  type="button"
                  disabled={!canStep}
                  onClick={() => stepAndAnnotate()}
                  className="h-10 border border-[var(--accent-blue)] bg-[#2e689b] px-4 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97] disabled:opacity-45 sm:h-9"
                >
                  下一节点
                </button>

                <div
                  role="group"
                  aria-label="自动推进倍速"
                  data-testid="autoplay-speed-control"
                  className="inline-flex divide-x divide-[var(--border-subtle)] border border-[var(--border-strong)] bg-[var(--bg-base)]"
                >
                  {(
                    [
                      { mode: 'paused', label: '暂停', activeClass: 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]' },
                      { mode: '1x', label: '1x', activeClass: 'bg-[#2e689b] font-semibold text-white' },
                      { mode: '2x', label: '2x', activeClass: 'bg-[var(--accent-gold)] font-semibold text-[#12161b]' },
                    ] as const
                  ).map((opt) => {
                    const isActive = activeAutoPlayMode === opt.mode;
                    const isDisabled = opt.mode !== 'paused' && !canStep && !isActive;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        translate={opt.mode === 'paused' ? undefined : 'no'}
                        disabled={isDisabled}
                        aria-pressed={isActive}
                        data-autoplay-mode={opt.mode}
                        onClick={() => handleSelectAutoPlayMode(opt.mode)}
                        className={`font-num h-10 px-3 text-[12px] transition-[transform,background-color,color] duration-150 focus-visible:relative focus-visible:z-10 active:scale-[0.97] disabled:opacity-45 sm:h-9 ${
                          isActive
                            ? opt.activeClass
                            : 'bg-[var(--bg-base)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={skipAnimations}
                  onClick={handleToggleSkip}
                  className={`h-10 border px-3 text-[12px] font-medium transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] sm:h-9 ${
                    skipAnimations
                      ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  跳过动画: {skipAnimations ? '开' : '关'}
                </button>
              </div>
            </section>

            {/* Archival Review Banner when inspecting a past year */}
            {isViewingPastYear ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--accent-blue)]/60 bg-[var(--bg-elevated)] px-3 py-2 text-[12px]">
                <span className="text-[var(--text-primary)]">
                  正在回看 <span className="font-num font-semibold">{activeYear}</span> 赛季完整档案
                </span>
                <button
                  type="button"
                  onClick={() => switchYearTab(currentYear)}
                  className="font-num h-9 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97] sm:h-8"
                >
                  回到当前年份 ({currentYear})
                </button>
              </div>
            ) : null}

            {/* Teletype / Fax Reverse-Chronological Log Stream */}
            <section
              id="career-year-log-panel"
              role="tabpanel"
              aria-labelledby={`career-year-tab-${activeYear}`}
              className="space-y-2"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                <div className="flex items-center gap-2">
                  <h2 className="font-num text-[12px] font-semibold text-[var(--text-primary)]">
                    {activeYear} 赛季电报战报流
                  </h2>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    最新战报自顶向下打印
                  </span>
                </div>
                <span className="font-num text-[11px] text-[var(--text-secondary)]">
                  共 {activeLogs.length} 条记录
                </span>
              </div>

              <LogStream
                year={activeYear}
                entries={activeLogs}
                skipAnimations={skipAnimations}
              />
            </section>
          </div>
        </div>
      </main>

      {/* Modals: queue Top20 -> RouletteWheel -> Steer Decision so strictly one aria-modal mounts at once */}
      <AnimatePresence mode="wait">
        {activeTop20Modal ? (
          <Top20PosterModal
            key={`top20_${activeTop20Modal.year}_${activeTop20Modal.rank}`}
            poster={activeTop20Modal}
            muted={muted}
            onDismiss={handleDismissTop20}
          />
        ) : destinyHighlight && !skipAnimations ? (
          <RouletteWheelModal
            key={destinyHighlight.id}
            highlight={destinyHighlight}
            muted={muted}
            autoAdvance={autoPlay}
            onDismiss={() => setDestinyHighlight(null)}
          />
        ) : career.pendingDecision ? (
          <DecisionModal
            key={career.pendingDecision.id}
            decision={career.pendingDecision}
            career={career}
            onSelect={handleSelectDecision}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
