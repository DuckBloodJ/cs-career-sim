import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { CareerLogEntry } from '../../types';
import {
  formatLogTimestamp,
  getLogBadgeLabel,
  getRatingColorClass,
} from './careerHelpers';

interface LogStreamProps {
  year: number;
  entries: readonly CareerLogEntry[];
  skipAnimations: boolean;
}

const TELETYPE_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 42,
  mass: 0.7,
};

function getCardFrameClass(entry: CareerLogEntry): string {
  switch (entry.severity) {
    case 'major':
      return 'border-[var(--accent-gold)]/70 border-l-2 border-l-[var(--accent-gold)] bg-[var(--bg-panel)]';
    case 't1':
      return 'border-[var(--border-subtle)] border-l-2 border-l-[var(--accent-blue)] bg-[var(--bg-panel)]';
    case 'negative':
      return 'border-[var(--accent-red)]/70 border-l-2 border-l-[var(--accent-red)] bg-[var(--bg-panel)]';
    case 'annual':
      return 'border-[var(--border-strong)] bg-[var(--bg-elevated)]';
    case 't2':
      return 'border-[var(--border-subtle)] bg-[var(--bg-base)]';
    default:
      return 'border-[var(--border-subtle)] bg-[var(--bg-panel)]';
  }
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
  const instant = skipAnimations || Boolean(shouldReduceMotion);

  if (entries.length === 0) {
    return (
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-10 text-center">
        <p className="text-[13px] font-medium text-[var(--text-primary)]">
          {year} 赛季暂无已归档赛场记录
        </p>
        <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
          点击上方“下一节点”或开启“自动 2x”，电报日志将自顶向下实时打印输出。
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="career-log-stream"
      aria-live="polite"
      aria-relevant="additions"
      className="space-y-2"
    >
      <AnimatePresence initial={false}>
        {entries.map((entry) => {
          const isCompactT2 = entry.severity === 't2' && entry.kind === 'tournament';

          return (
            <motion.article
              key={entry.id}
              data-log-id={entry.id}
              data-log-year={entry.year}
              data-log-severity={entry.severity}
              layout={!instant}
              initial={
                instant
                  ? false
                  : {
                      opacity: 0,
                      y: -14,
                      clipPath: 'inset(0 0 100% 0)',
                    }
              }
              animate={{
                opacity: 1,
                y: 0,
                clipPath: 'inset(0 0 0% 0)',
              }}
              transition={
                instant
                  ? { duration: 0 }
                  : {
                      duration: 0.22,
                      ease: [0.23, 1, 0.32, 1],
                      layout: TELETYPE_SPRING,
                    }
              }
              className={`border ${getCardFrameClass(entry)} ${
                isCompactT2 ? 'px-3 py-2' : 'px-3.5 py-2.5'
              }`}
            >
              {isCompactT2 ? (
                /* LOD-1 T2 Tournament: single-row compact gray-bordered wire line */
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                      {formatLogTimestamp(entry.date)}
                    </span>
                    <span className="shrink-0 border border-[var(--border-subtle)] px-1 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]">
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
                /* LOD-2 / LOD-3 / Negative / Annual / Gap Event detailed wire card */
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
                      <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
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

                  <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-primary)]/90">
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
  );
}
