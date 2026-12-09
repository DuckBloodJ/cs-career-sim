import { motion, useReducedMotion } from 'framer-motion';

export type ReelPhase = 'idle' | 'spinning' | 'locked';

interface MechanicalReelTrackProps {
  items: readonly string[];
  finalText: string;
  rowHeight: number;
  phase: ReelPhase;
  durationMs: number;
  delayMs?: number;
  accent?: 'gold' | 'blue' | 'default';
  placeholder?: string;
  spinKey: string | number;
  textSizeClass?: string;
}

const DECEL_EASE: [number, number, number, number] = [0.12, 1, 0.22, 1];

export function MechanicalReelTrack({
  items,
  finalText,
  rowHeight,
  phase,
  durationMs,
  delayMs = 0,
  accent = 'default',
  placeholder = '--',
  spinKey,
  textSizeClass = 'text-[12px]',
}: MechanicalReelTrackProps) {
  const shouldReduceMotion = useReducedMotion();
  const trackItems = items.length > 0 ? items : [finalText];
  const targetOffset = -(trackItems.length - 1) * rowHeight;

  const isLocked = phase === 'locked';
  const borderClass = isLocked
    ? accent === 'gold'
      ? 'border-[var(--accent-gold)] bg-[var(--bg-panel)]'
      : accent === 'blue'
        ? 'border-[var(--accent-blue)] bg-[var(--bg-panel)]'
        : 'border-[var(--border-strong)] bg-[var(--bg-panel)]'
    : 'border-[var(--border-subtle)] bg-[var(--bg-base)]';

  const lockedTextClass =
    accent === 'gold'
      ? 'text-[var(--accent-gold)]'
      : accent === 'blue'
        ? 'text-[#6ca6d9]'
        : 'text-[var(--text-primary)]';

  const detentClass =
    accent === 'gold'
      ? 'bg-[var(--accent-gold)]'
      : accent === 'blue'
        ? 'bg-[var(--accent-blue)]'
        : 'bg-[var(--accent-green)]';

  return (
    <div
      style={{ height: `${rowHeight}px` }}
      className={`relative overflow-hidden border px-3 transition-[border-color,background-color] duration-150 ${borderClass}`}
    >
      {/* Left/Right mechanical lock detents */}
      {isLocked ? (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 top-1/2 h-3 w-0.5 -translate-y-1/2 ${detentClass}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-0 top-1/2 h-3 w-0.5 -translate-y-1/2 ${detentClass}`}
          />
        </>
      ) : null}

      {/* Recessed drum top/bottom shading while spinning */}
      {phase === 'spinning' && !shouldReduceMotion ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-2.5"
            style={{ background: 'linear-gradient(to bottom, #12161b, transparent)' }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-2.5"
            style={{ background: 'linear-gradient(to top, #12161b, transparent)' }}
          />
        </>
      ) : null}

      {phase === 'idle' ? (
        <div
          style={{ height: `${rowHeight}px` }}
          className={`font-num flex items-center truncate text-[var(--text-secondary)] ${textSizeClass}`}
        >
          {placeholder}
        </div>
      ) : isLocked || shouldReduceMotion ? (
        <motion.div
          key={`locked_${spinKey}`}
          initial={{ opacity: 0.7 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
          style={{ height: `${rowHeight}px` }}
          className={`font-num flex items-center truncate font-semibold ${textSizeClass} ${lockedTextClass}`}
        >
          {finalText}
        </motion.div>
      ) : (
        <motion.div
          key={`spin_${spinKey}`}
          initial={{ transform: 'translateY(0px)' }}
          animate={{ transform: `translateY(${targetOffset}px)` }}
          transition={{
            duration: durationMs / 1000,
            delay: delayMs / 1000,
            ease: DECEL_EASE,
          }}
        >
          {trackItems.map((text, itemIdx) => (
            <div
              key={`${spinKey}_${itemIdx}`}
              style={{ height: `${rowHeight}px` }}
              className={`font-num flex items-center truncate ${textSizeClass} ${
                itemIdx === trackItems.length - 1
                  ? `font-semibold ${lockedTextClass}`
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {text}
            </div>
          ))}
        </motion.div>
      )}
    </div>
  );
}
