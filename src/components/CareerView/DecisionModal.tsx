import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { TEAMS } from '../../data';
import type { CareerState, PendingCareerDecision } from '../../types';
import { TeamLogo } from '../TeamLogo';
import { formatCareerDate, interpolateDecisionPrompt } from './careerHelpers';

const KNOWN_TEAM_IDS = new Set(TEAMS.map((t) => t.id));

interface DecisionModalProps {
  decision: PendingCareerDecision;
  career: CareerState;
  onSelect: (choiceId: string) => void;
}

const KIND_LABELS: Record<PendingCareerDecision['kind'], { tag: string; heading: string }> = {
  career_event: { tag: 'CAREER DECISION', heading: '生涯重大命运抉择' },
  transfer: { tag: 'TRANSFER WINDOW', heading: '休赛期转会报价' },
  retirement: { tag: 'CAREER CROSSROADS', heading: '职业生涯去留判定' },
};

export function DecisionModal({ decision, career, onSelect }: DecisionModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const firstOptionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    firstOptionRef.current?.focus();
    return () => {
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [decision.id]);

  const meta = KIND_LABELS[decision.kind];
  const promptText = interpolateDecisionPrompt(decision, career);
  const offersById = new Map((decision.offers ?? []).map((o) => [o.teamId, o]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="presentation"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="career-decision-heading"
        data-testid="career-decision-modal"
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        style={{ transformOrigin: 'center' }}
        className="flex max-h-[85vh] w-full max-w-xl flex-col border border-[var(--accent-gold)] bg-[var(--bg-panel)]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              translate="no"
              className="font-num shrink-0 border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
            >
              {meta.tag}
            </span>
            <h2
              id="career-decision-heading"
              className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {meta.heading}
            </h2>
          </div>
          <span className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]">
            {formatCareerDate(decision.date)}
          </span>
        </div>

        <div className="overscroll-contain space-y-4 overflow-y-auto p-4">
          <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">{promptText}</p>

          <div className="space-y-2">
            {decision.options.map((option, idx) => {
              const offer = offersById.get(option.id);
              const offerTeamId =
                offer?.teamId ??
                (decision.kind === 'transfer' && KNOWN_TEAM_IDS.has(option.id) ? option.id : null);
              return (
                <button
                  key={option.id}
                  ref={idx === 0 ? firstOptionRef : undefined}
                  type="button"
                  data-decision-option={option.id}
                  onClick={() => onSelect(option.id)}
                  className="flex w-full items-center justify-between gap-3 border border-[var(--border-strong)] bg-[var(--bg-base)] px-3.5 py-3 text-left transition-[transform,background-color,border-color] duration-150 hover:border-[var(--accent-blue)] hover:bg-[var(--bg-elevated)] active:scale-[0.98]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-num shrink-0 border border-[var(--border-strong)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-secondary)]">
                        {idx + 1}
                      </span>
                      {offerTeamId ? (
                        <TeamLogo
                          teamId={offerTeamId}
                          teamName={offer?.teamName}
                          size="sm"
                        />
                      ) : null}
                      <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                        {option.label}
                      </span>
                    </div>
                    {offer ? (
                      <p className="font-num mt-1 pl-7 text-[11px] text-[var(--text-secondary)]">
                        赛区 {offer.region} · 战队战力 {offer.basePower}
                        {offer.isInternational ? ' · 国际纵队' : ''}
                        {offer.isRenewal ? ' · 原队续约' : ''}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-[#6ca6d9]">选择</span>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-[var(--text-secondary)]">
            掌舵模式已暂停自动推进，请选择一项决定以继续生涯。
          </p>
        </div>
      </motion.div>
    </div>
  );
}
