import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type {
  FinalMatchSession,
  FinalTacticalOption,
  FormTier,
  PendingFinalTacticalDecision,
} from '../../types';
import {
  collectPlayByPlayFeed,
  extractFormSnapshot,
  formatPhaseLabel,
  getNextActionLabel,
} from './finalHelpers';

interface LiveFeedPanelProps {
  session: FinalMatchSession;
  isPlayerIGL: boolean;
  isAutoPlaying: boolean;
  skipAnimations: boolean;
  onStep: () => void;
  onToggleAutoPlay: () => void;
  onSkipToResult: () => void;
  onSelectTacticalChoice: (choiceId: FinalTacticalOption['id']) => void;
}

const FORM_TIER_CLASS: Record<FormTier, string> = {
  S: 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]',
  A: 'border-[var(--accent-green)] bg-[var(--accent-green)]/10 text-[var(--accent-green)]',
  B: 'border-[var(--border-strong)] bg-[var(--bg-base)] text-[var(--text-secondary)]',
  C: 'border-[var(--accent-red)] bg-[var(--accent-red)]/15 text-[#e07070]',
};

const PHASE_BADGE_CLASS: Record<'half1' | 'half2' | 'overtime' | 'tactics', string> = {
  half1: 'border-[var(--border-strong)] text-[var(--text-secondary)]',
  half2: 'border-[var(--accent-blue)] text-[#6ca6d9]',
  overtime: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  tactics: 'border-[var(--accent-green)] text-[var(--accent-green)]',
};

function TacticalDecisionPanel({
  decision,
  isPlayerIGL,
  onSelect,
}: {
  decision: PendingFinalTacticalDecision;
  isPlayerIGL: boolean;
  onSelect: (choiceId: FinalTacticalOption['id']) => void;
}) {
  const phaseLabel = decision.phase === 'overtime' ? '加时赛决胜时刻' : '下半场关键战术暂停';
  const iglBonus = decision.iglReadTriggered ? 0.05 : 0;

  return (
    <div
      data-testid="final-tactical-panel"
      role="region"
      aria-label="决赛关键局战术抉择"
      aria-live="polite"
      className="border border-[var(--accent-gold)] bg-[var(--bg-elevated)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <div className="flex items-center gap-2">
          <span
            translate="no"
            className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
          >
            TACTICAL TIMEOUT
          </span>
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">{phaseLabel}</h3>
        </div>
        <span className="font-num text-[12px] font-semibold text-[var(--text-primary)]">
          {decision.map} · {decision.scoreA} : {decision.scoreB}
        </span>
      </div>

      {decision.iglReadTriggered ? (
        <div
          data-testid="igl-read-badge"
          className="mt-2.5 border border-[var(--accent-gold)]/80 bg-[var(--bg-base)] px-3 py-2 text-[12px] text-[var(--accent-gold)]"
        >
          <span translate="no" className="font-num mr-1.5 font-semibold">
            [IGL READ]
          </span>
          指挥洞察触发：成功读懂对手攻防重心，本半场额外获得{' '}
          <span className="font-num font-semibold">+5%</span> 胜率修正加成。
        </div>
      ) : isPlayerIGL ? (
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          作为队内指挥，请选择下一阶段的战术执行方向以修正半场胜率权重。
        </p>
      ) : (
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          进入赛点 / 胶着半场节点，请选择本队下半场核心打法（二选一修正胜率）。
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2">
        {decision.options.map((opt, idx) => {
          const totalPct = Math.round((opt.winProbDelta + iglBonus) * 100);
          return (
            <button
              key={opt.id}
              type="button"
              data-tactical-option={opt.id}
              onClick={() => onSelect(opt.id)}
              className="flex min-h-[44px] w-full items-center justify-between gap-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-2.5 text-left transition-[transform,border-color,background-color] duration-150 hover:border-[var(--accent-blue)] hover:bg-[var(--bg-base)] active:scale-[0.98]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-num shrink-0 border border-[var(--border-strong)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-secondary)]">
                  {idx + 1}
                </span>
                <span className="text-[13px] font-medium text-[var(--text-primary)]">
                  {opt.label}
                </span>
              </div>
              <span className="font-num shrink-0 border border-[var(--accent-green)]/70 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-green)]">
                +{totalPct}% 胜率
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LiveFeedPanel({
  session,
  isPlayerIGL,
  isAutoPlaying,
  skipAnimations,
  onStep,
  onToggleAutoPlay,
  onSkipToResult,
  onSelectTacticalChoice,
}: LiveFeedPanelProps) {
  const shouldReduceMotion = useReducedMotion();
  const instant = skipAnimations || Boolean(shouldReduceMotion);

  const isCompleted = session.status === 'completed';
  const hasPendingTactics = session.pendingTacticalDecision !== null;
  const formSnapshot = extractFormSnapshot(session);
  const feedItems = collectPlayByPlayFeed(session);
  const nextStepLabel = getNextActionLabel(session);

  return (
    <section
      aria-label="关键局实况与战术抉择"
      className="flex min-w-0 flex-col border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      {/* Playback Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            决赛实况与状态播报
          </h2>
          <span className="font-num text-[11px] text-[var(--text-secondary)]">
            {feedItems.length} 条战报
          </span>
        </div>

        {!isCompleted ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={hasPendingTactics}
              onClick={onStep}
              className="h-10 border border-[var(--accent-blue)] bg-[#2e689b] px-3 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97] disabled:opacity-45 sm:h-8"
            >
              {nextStepLabel}
            </button>

            <button
              type="button"
              disabled={hasPendingTactics && !isAutoPlaying}
              aria-pressed={isAutoPlaying}
              onClick={onToggleAutoPlay}
              className={`h-10 border px-2.5 text-[12px] font-medium transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] disabled:opacity-45 sm:h-8 ${
                isAutoPlaying
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] font-semibold text-[#12161b]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-blue)]'
              }`}
            >
              {isAutoPlaying ? '暂停播放' : '自动播放'}
            </button>

            <button
              type="button"
              onClick={onSkipToResult}
              className="h-10 border border-[var(--border-strong)] bg-[var(--bg-base)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
            >
              跳过直达赛果
            </button>
          </div>
        ) : (
          <span
            translate="no"
            className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
          >
            MATCH COMPLETE
          </span>
        )}
      </div>

      <div className="space-y-3 p-3.5">
        {/* Steer Mode Tactical Choice Panel */}
        {session.pendingTacticalDecision ? (
          <TacticalDecisionPanel
            decision={session.pendingTacticalDecision}
            isPlayerIGL={isPlayerIGL}
            onSelect={onSelectTacticalChoice}
          />
        ) : null}

        {/* 10-Player Map Form Roll Strip (S / A / B / C) */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              全员 10 人单图状态抽取
            </h3>
            <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
              {formSnapshot ? formSnapshot.mapLabel : '等待开图抽取'}
            </span>
          </div>

          {formSnapshot ? (
            <div className="mt-2.5 space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {/* Team A 5-player form */}
                <div>
                  <p className="mb-1.5 truncate text-[11px] font-semibold text-[#6ca6d9]">
                    {session.teamAName}
                  </p>
                  <ul className="space-y-1">
                    {formSnapshot.teamA.map((entry) => (
                      <li
                        key={entry.playerId}
                        className={`flex items-center justify-between gap-2 border px-2 py-1 text-[12px] ${
                          entry.isPlayer
                            ? 'border-[var(--accent-blue)]/70 bg-[var(--accent-blue)]/10'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)]'
                        }`}
                      >
                        <span className="min-w-0 truncate text-[var(--text-primary)]">
                          {entry.name}
                          {entry.isPlayer ? (
                            <span
                              translate="no"
                              className="font-num ml-1.5 text-[11px] text-[#6ca6d9]"
                            >
                              [YOU]
                            </span>
                          ) : null}
                        </span>
                        <span
                          translate="no"
                          data-form-tier={entry.tier}
                          data-form-branch={entry.branch}
                          className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${FORM_TIER_CLASS[entry.tier]}`}
                        >
                          {entry.tier}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Team B 5-player form */}
                <div>
                  <p className="mb-1.5 truncate text-[11px] font-semibold text-[var(--accent-gold)]">
                    {session.teamBName}
                  </p>
                  <ul className="space-y-1">
                    {formSnapshot.teamB.map((entry) => (
                      <li
                        key={entry.playerId}
                        className="flex items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[12px]"
                      >
                        <span className="min-w-0 truncate text-[var(--text-primary)]">
                          {entry.name}
                        </span>
                        <span
                          translate="no"
                          data-form-tier={entry.tier}
                          data-form-branch={entry.branch}
                          className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${FORM_TIER_CLASS[entry.tier]}`}
                        >
                          {entry.tier}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Heavy-tail Life Game / Soft-Foot Callouts */}
              {formSnapshot.alerts.length > 0 ? (
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                  {formSnapshot.alerts.map((alert) => (
                    <div
                      key={`${alert.playerId}_${alert.branch}`}
                      data-form-alert={alert.branch}
                      className={`flex items-center gap-2 border px-2.5 py-1.5 text-[12px] ${
                        alert.branch === 'life_game'
                          ? 'border-[var(--accent-gold)] bg-[var(--bg-panel)] text-[var(--accent-gold)]'
                          : 'border-[var(--accent-red)] bg-[var(--bg-panel)] text-[#e07070]'
                      }`}
                    >
                      <span
                        translate="no"
                        className="font-num shrink-0 border border-current px-1 py-0.5 text-[11px] font-semibold leading-none"
                      >
                        {alert.branch === 'life_game' ? 'LIFE GAME' : 'SOFT FOOT'}
                      </span>
                      <span className="text-[var(--text-primary)]">{alert.text}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-[var(--text-secondary)]">
              开图时将为交战双方 10 名选手分别抽取重尾状态（S / A / B / C），随时可能出现辅助 Life Game 或顶星软脚名场面。
            </p>
          )}
        </div>

        {/* Key Round Play-by-Play Wire Feed */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              关键局战报流
            </h3>
            <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
              PLAY-BY-PLAY
            </span>
          </div>

          {feedItems.length === 0 ? (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3.5 py-6 text-center text-[12px] text-[var(--text-secondary)]">
              史实地图 BP 已完成，点击上方“{nextStepLabel}”或“自动播放”进入总决赛首图较量。
            </div>
          ) : (
            <div
              data-testid="final-playbyplay-feed"
              aria-live="polite"
              aria-relevant="additions"
              className="overscroll-contain max-h-[300px] space-y-1.5 overflow-y-auto pr-0.5"
            >
              <AnimatePresence initial={false}>
                {feedItems.map((item) => (
                  <motion.article
                    key={item.key}
                    initial={instant ? false : { opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      instant
                        ? { duration: 0 }
                        : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }
                    }
                    className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          translate="no"
                          className="font-num border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]"
                        >
                          M{item.mapOrder} · {item.map}
                        </span>
                        <span
                          className={`border px-1.5 py-0.5 text-[11px] font-medium leading-none ${PHASE_BADGE_CLASS[item.phase]}`}
                        >
                          {formatPhaseLabel(item.phase)}
                        </span>
                      </div>

                      <span className="font-num text-[12px] font-semibold text-[var(--text-primary)]">
                        {item.scoreA} : {item.scoreB}
                      </span>
                    </div>

                    <p className="mt-1.5 text-[13px] leading-snug text-[var(--text-primary)]">
                      {item.summary}
                    </p>
                  </motion.article>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
