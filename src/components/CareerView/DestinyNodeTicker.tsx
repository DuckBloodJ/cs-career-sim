import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { DestinyTurnHighlight } from './careerHelpers';

interface DestinyNodeTickerProps {
  highlight: DestinyTurnHighlight;
  onDismiss: () => void;
}

const ROW_HEIGHT = 28;

export function DestinyNodeTicker({ highlight, onDismiss }: DestinyNodeTickerProps) {
  const shouldReduceMotion = useReducedMotion();
  const [locked, setLocked] = useState(Boolean(shouldReduceMotion));

  useEffect(() => {
    if (shouldReduceMotion) {
      setLocked(true);
      return;
    }
    setLocked(false);
    const lockTimer = window.setTimeout(() => setLocked(true), 460);
    return () => window.clearTimeout(lockTimer);
  }, [highlight.id, shouldReduceMotion]);

  const items = [...highlight.decoys, highlight.finalText];
  const targetOffset = -(items.length - 1) * ROW_HEIGHT;
  const isBlue = highlight.accent === 'blue';
  const frameBorderClass = isBlue ? 'border-[var(--accent-blue)]' : 'border-[var(--accent-gold)]';
  const accentTextClass = isBlue ? 'text-[#6ca6d9]' : 'text-[var(--accent-gold)]';

  return (
    <div
      data-testid="destiny-node-ticker"
      data-ticker-accent={highlight.accent}
      aria-live="polite"
      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 border ${frameBorderClass} bg-[var(--bg-elevated)] px-3 py-1.5`}
    >
      <div className="flex items-center gap-1.5">
        <span
          translate="no"
          className={`font-num border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${frameBorderClass} ${accentTextClass}`}
        >
          {highlight.tag}
        </span>
        <span className="hidden text-[11px] font-medium text-[var(--text-secondary)] sm:inline">
          {highlight.label}
        </span>
      </div>

      <div
        style={{ height: `${ROW_HEIGHT}px` }}
        className="relative overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-base)] px-2"
      >
        {shouldReduceMotion ? (
          <div
            style={{ height: `${ROW_HEIGHT}px` }}
            className={`flex items-center truncate text-[12px] font-semibold ${accentTextClass}`}
          >
            {highlight.finalText}
          </div>
        ) : (
          <motion.div
            key={highlight.id}
            initial={{ y: 0 }}
            animate={{ y: targetOffset }}
            transition={{ duration: 0.45, ease: [0.16, 1.04, 0.3, 1] }}
          >
            {items.map((text, idx) => (
              <div
                key={`${highlight.id}_${idx}`}
                style={{ height: `${ROW_HEIGHT}px` }}
                className={`flex items-center truncate text-[12px] ${
                  idx === items.length - 1
                    ? `font-semibold ${accentTextClass}`
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {text}
              </div>
            ))}
          </motion.div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span
          translate="no"
          className={`font-num text-[11px] font-medium ${
            locked ? 'text-[var(--accent-green)]' : 'text-[var(--text-secondary)]'
          }`}
        >
          {locked ? 'LOCK' : 'ROLL'}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="关闭节点抽签提示"
          className="h-8 border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 text-[11px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.97]"
        >
          关闭
        </button>
      </div>
    </div>
  );
}
