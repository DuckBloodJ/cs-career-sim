import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import type { CareerLogEntry } from '../../types';
import {
  formatLogTimestamp,
  getLogBadgeLabel,
  getRatingColorClass,
  isSecondaryTimelineEntry,
} from './careerHelpers';

interface LogStreamProps {
  year: number;
  entries: readonly CareerLogEntry[];
  skipAnimations: boolean;
}

const TELETYPE_LAYOUT_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

const TELETYPE_EASE: [number, number, number, number] = [0.23, 1, 0.32, 1];

function getPrimaryFrameClass(entry: CareerLogEntry): string {
  switch (entry.severity) {
    case 'major':
      return 'border-[var(--accent-gold)]/70 border-l-[3px] border-l-[var(--accent-gold)] bg-[var(--bg-panel)]';
    case 't1':
      return 'border-[var(--border-subtle)] border-l-[3px] border-l-[var(--accent-blue)] bg-[var(--bg-panel)]';
    case 'negative':
      return 'border-[var(--accent-red)]/70 border-l-[3px] border-l-[var(--accent-red)] bg-[var(--bg-panel)]';
    case 'annual':
      return 'border-[var(--border-strong)] border-l-[3px] border-l-[var(--border-strong)] bg-[var(--bg-elevated)]';
    case 't2':
      return 'border-[var(--border-subtle)] border-l-[3px] border-l-[var(--border-strong)] bg-[var(--bg-base)]';
    default:
      return 'border-[var(--border-subtle)] border-l-[3px] border-l-[var(--border-strong)] bg-[var(--bg-panel)]';
  }
}

function getSecondaryFrameClass(entry: CareerLogEntry): string {
  if (entry.severity === 'negative') {
    return 'border-[var(--accent-red)]/55 border-l-2 border-l-[var(--accent-red)] bg-[var(--bg-base)]';
  }
  return 'border-[var(--border-subtle)] bg-[var(--bg-base)]/80';
}

function getBadgeStyleClass(entry: CareerLogEntry): string {
  switch (entry.severity) {
    case 'major':
      return 'border-[var(--accent-gold)] text-[var(--accent-gold)]';
    case 't1':
      return 'border-[var(--accent-blue)] text-[#6ca6d9]';
    case 'negative':
      return 'border-[var(--accent-red)] text-[#e07070]';
    case 'annual':
      return 'border-[var(--border-strong)] text-[var(--text-primary)]';
    default:
      return 'border-[var(--border-subtle)] text-[var(--text-secondary)]';
  }
}

export function LogStream({ year, entries, skipAnimations }: LogStreamProps) {
  const shouldReduceMotion = useReducedMotion();
  const instant = skipAnimations;
  const reduced = Boolean(shouldReduceMotion);

  if (entries.length === 0) {
    return (
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-10 text-center">
        <p className="text-[13px] font-medium text-[var(--text-primary)]">
          {year} 赛季暂无已归档赛场记录
        </p>
        <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
          点击“下一节点”或选择 1x / 2x 自动推进，战报将自顶向下打印输出。
        </p>
      </div>
    );
  }

  return (
    <LayoutGroup id={`career-log-group-${year}`}>
      <div
        key={year}
        data-testid="career-log-stream"
        aria-live="polite"
        aria-relevant="additions"
        className="flex flex-col gap-2 overflow-x-clip"
      >
        <AnimatePresence initial={false}>
          {entries.map((entry, idx) => {
            const isSecondary = isSecondaryTimelineEntry(entry);
            const isCompactT2 = !isSecondary && entry.severity === 't2' && entry.kind === 'tournament';

            const initialState = instant
              ? false
              : reduced
                ? { opacity: 0 }
                : { opacity: 0, y: -28, scaleY: 0.92 };

            const animateState = reduced
              ? { opacity: 1 }
              : { opacity: 1, y: 0, scaleY: 1 };

            const transitionConfig = instant
              ? { duration: 0 }
              : reduced
                ? { duration: 0.16, ease: TELETYPE_EASE }
                : {
                    duration: 0.25,
                    ease: TELETYPE_EASE,
                    layout: TELETYPE_LAYOUT_SPRING,
                  };

            return (
              <motion.article
                key={entry.id}
                data-log-id={entry.id}
                data-log-year={entry.year}
                data-log-severity={entry.severity}
                data-log-tier={isSecondary ? 'secondary' : 'primary'}
                layout={instant || reduced ? false : 'position'}
                initial={initialState}
                animate={animateState}
                transition={transitionConfig}
                style={{ transformOrigin: 'top center' }}
                className={
                  isSecondary
                    ? `relative ml-7 border px-3 py-2 ${getSecondaryFrameClass(entry)}`
                    : `border ${getPrimaryFrameClass(entry)} ${
                        isCompactT2 ? 'px-3 py-2' : 'px-3.5 py-3'
                      }`
                }
              >
                {/* Thin vertical connector guide for indented secondary dynamic entries */}
                {isSecondary ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -left-4 bottom-0 w-px bg-[var(--border-subtle)] ${
                        idx === 0 ? 'top-0' : '-top-2'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-4 top-4 h-px w-4 bg-[var(--border-subtle)]"
                    />
                  </>
                ) : null}

                {isCompactT2 ? (
                  /* LOD-1 T2 Tournament: single-row compact primary wire line */
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                        {formatLogTimestamp(entry.date)}
                      </span>
                      <span className="shrink-0 border border-[var(--border-strong)] px-1 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]">
                        T2
                      </span>
                      <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                        {entry.title}
                      </span>
                    </div>
                    {entry.rating !== undefined ? (
                      <span
                        className={`font-num shrink-0 text-[12px] font-semibold ${getRatingColorClass(entry.rating)}`}
                      >
                        RTG {entry.rating.toFixed(2)}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  /* Primary (Major / T1 / Qualifier / Annual) or Secondary (News / Gap Event) card */
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                          {formatLogTimestamp(entry.date)}
                        </span>
                        <span
                          className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-medium leading-none ${getBadgeStyleClass(entry)}`}
                        >
                          {getLogBadgeLabel(entry)}
                        </span>
                        <h3
                          className={`truncate font-semibold ${
                            isSecondary
                              ? 'text-[12px] text-[var(--text-primary)]/90'
                              : 'text-[13px] text-[var(--text-primary)]'
                          }`}
                        >
                          {entry.title}
                        </h3>
                      </div>

                      {entry.rating !== undefined ? (
                        <span
                          className={`font-num shrink-0 text-[12px] font-semibold ${getRatingColorClass(entry.rating)}`}
                        >
                          Rating {entry.rating.toFixed(2)}
                        </span>
                      ) : null}
                    </div>

                    <p
                      className={
                        isSecondary
                          ? 'mt-1 text-[12px] leading-snug text-[var(--text-secondary)]'
                          : 'mt-1.5 text-[13px] leading-relaxed text-[var(--text-primary)]/90'
                      }
                    >
                      {entry.body}
                    </p>

                    {entry.quotes.length > 0 ? (
                      <div className="mt-2 space-y-1 border-l border-[var(--border-strong)] pl-2.5">
                        {entry.quotes.map((quote, qIdx) => (
                          <p
                            key={`${entry.id}_q_${qIdx}`}
                            className="text-[12px] leading-snug text-[var(--text-secondary)]"
                          >
                            <span className="font-num mr-1.5 text-[11px] font-medium text-[var(--text-primary)]/80">
                              {quote.prefix}
                            </span>
                            <span>{quote.text}</span>
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
