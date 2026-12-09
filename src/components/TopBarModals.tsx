import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ACHIEVEMENTS } from '../data';
import { useMetaStore } from '../store';
import { CountryFlag } from './CountryFlag';
import { TeamLogo } from './TeamLogo';
import { WorldlineStatsContent } from './WorldlineStatsPanel';
import type { WorldlineStatsState } from './useWorldlineStats';

interface ModalShellProps {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}

function ModalShell({ title, subtitle, onClose, children }: ModalShellProps) {
  const shouldReduceMotion = useReducedMotion();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        style={{ transformOrigin: 'center' }}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col border border-[var(--border-strong)] bg-[var(--bg-panel)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-secondary)] transition-[transform,background-color,color,border-color] duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] active:scale-[0.97]"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5" />
            </svg>
          </button>
        </div>
        <div className="overscroll-contain overflow-y-auto p-4">{children}</div>
      </motion.div>
    </div>
  );
}

export function WorldlineModal({
  stats,
  onClose,
}: {
  stats: WorldlineStatsState;
  onClose: () => void;
}) {
  return (
    <ModalShell title="全服世界线统计" subtitle="匿名全球统计节点" onClose={onClose}>
      <WorldlineStatsContent stats={stats} />
    </ModalShell>
  );
}

const WORLDLINE_ACHIEVEMENTS = ACHIEVEMENTS.filter((a) => a.scope === 'worldline');
const LOCAL_ACHIEVEMENTS = ACHIEVEMENTS.filter((a) => a.scope === 'local');

export function HallOfFameModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'hof' | 'achievements'>('hof');
  const hofTabRef = useRef<HTMLButtonElement>(null);
  const achTabRef = useRef<HTMLButtonElement>(null);
  const hallOfFame = useMetaStore((s) => s.hallOfFame);
  const unlockedIds = useMetaStore((s) => s.unlockedAchievementIds);
  const unlockedSet = new Set(unlockedIds);

  const switchTab = (next: 'hof' | 'achievements', moveFocus = false) => {
    setTab(next);
    if (moveFocus) {
      (next === 'hof' ? hofTabRef : achTabRef).current?.focus();
    }
  };

  return (
    <ModalShell title="名人堂与成就图鉴" subtitle="本地存档 · TOP 5 荣誉档案" onClose={onClose}>
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="名人堂与图鉴切换"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              switchTab(tab === 'hof' ? 'achievements' : 'hof', true);
            } else if (e.key === 'Home') {
              e.preventDefault();
              switchTab('hof', true);
            } else if (e.key === 'End') {
              e.preventDefault();
              switchTab('achievements', true);
            }
          }}
          className="grid grid-cols-2 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-0.5"
        >
          <button
            ref={hofTabRef}
            id="hof-modal-tab-hof"
            type="button"
            role="tab"
            tabIndex={tab === 'hof' ? 0 : -1}
            aria-selected={tab === 'hof'}
            aria-controls="hof-modal-panel"
            onClick={() => switchTab('hof')}
            className={`min-h-[36px] px-3 py-2 text-[12px] font-medium transition-[background-color,color] duration-150 ${
              tab === 'hof'
                ? 'bg-[#2e689b] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            本地名人堂 (<span className="font-num">{hallOfFame.length}/5</span>)
          </button>
          <button
            ref={achTabRef}
            id="hof-modal-tab-achievements"
            type="button"
            role="tab"
            tabIndex={tab === 'achievements' ? 0 : -1}
            aria-selected={tab === 'achievements'}
            aria-controls="hof-modal-panel"
            onClick={() => switchTab('achievements')}
            className={`min-h-[36px] px-3 py-2 text-[12px] font-medium transition-[background-color,color] duration-150 ${
              tab === 'achievements'
                ? 'bg-[#2e689b] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            成就图鉴 (<span className="font-num">{unlockedIds.length}/{ACHIEVEMENTS.length}</span>)
          </button>
        </div>

        <div
          id="hof-modal-panel"
          role="tabpanel"
          aria-labelledby={tab === 'hof' ? 'hof-modal-tab-hof' : 'hof-modal-tab-achievements'}
        >
        {tab === 'hof' ? (
          hallOfFame.length === 0 ? (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-4 py-8 text-center">
              <p className="text-[13px] font-medium text-[var(--text-primary)]">暂无名人堂归档记录</p>
              <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                完成任意一局职业生涯模拟后，系统将按综合荣誉分自动收录前五名档案。
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-base)]">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)]">
                    <th scope="col" className="px-3 py-2 font-semibold">#</th>
                    <th scope="col" className="px-3 py-2 font-semibold">选手 / 战队</th>
                    <th scope="col" className="px-3 py-2 font-semibold">印章</th>
                    <th scope="col" className="font-num px-3 py-2 text-right font-semibold">Rating</th>
                    <th scope="col" className="font-num px-3 py-2 text-right font-semibold">Major / S</th>
                    <th scope="col" className="font-num px-3 py-2 text-right font-semibold">HLTV 最高</th>
                    <th scope="col" className="font-num px-3 py-2 text-right font-semibold">荣誉分</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {hallOfFame.map((entry, idx) => (
                    <tr key={entry.id} className="hover:bg-[var(--bg-panel)]">
                      <td className="font-num px-3 py-2.5 font-semibold text-[var(--accent-gold)]">
                        #{idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <CountryFlag code={entry.countryCode} size="xs" />
                          <span className="font-semibold text-[var(--text-primary)]">
                            {entry.playerId}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                          <TeamLogo
                            teamId={entry.lastTeamId}
                            teamName={entry.lastTeamName}
                            size="xs"
                          />
                          <span>
                            {entry.lastTeamName} ·{' '}
                            <span className="font-num">
                              {entry.debutYear}-{entry.endYear}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          translate="no"
                          className={`font-num inline-block border px-1.5 py-0.5 text-[11px] ${
                            entry.seal === 'GOAT' || entry.seal === 'HALL OF FAME'
                              ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                              : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {entry.seal}
                        </span>
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-[var(--text-primary)]">
                        {entry.careerAvgRating.toFixed(2)}
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-[var(--text-primary)]">
                        {entry.majorTitles} / {entry.t1Titles}
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-[var(--text-primary)]">
                        {entry.bestHltvRank !== null ? `#${entry.bestHltvRank}` : '--'}
                      </td>
                      <td className="font-num px-3 py-2.5 text-right font-semibold text-[var(--accent-gold)]">
                        {entry.honorScore.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="space-y-4">
            <AchievementGroup
              heading="全服世界线成就"
              items={WORLDLINE_ACHIEVEMENTS}
              unlockedSet={unlockedSet}
              accentGold
            />
            <AchievementGroup
              heading="生涯本地成就"
              items={LOCAL_ACHIEVEMENTS}
              unlockedSet={unlockedSet}
            />
          </div>
        )}
        </div>
      </div>
    </ModalShell>
  );
}

function AchievementGroup({
  heading,
  items,
  unlockedSet,
  accentGold = false,
}: {
  heading: string;
  items: typeof ACHIEVEMENTS;
  unlockedSet: ReadonlySet<string>;
  accentGold?: boolean;
}) {
  const count = items.filter((a) => unlockedSet.has(a.id)).length;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
        <h3 className="text-[12px] font-semibold text-[var(--text-primary)]">{heading}</h3>
        <span className="font-num text-[11px] text-[var(--text-secondary)]">
          {count}/{items.length}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((ach) => {
          const unlocked = unlockedSet.has(ach.id);
          return (
            <div
              key={ach.id}
              className={`border px-3 py-2 ${
                unlocked
                  ? accentGold
                    ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                    : 'border-[var(--accent-green)] bg-[var(--bg-elevated)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                  {ach.name}
                </span>
                <span
                  className={`font-num shrink-0 border px-1 py-0.5 text-[11px] leading-none ${
                    unlocked
                      ? accentGold
                        ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                        : 'border-[var(--accent-green)] text-[var(--accent-green)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {unlocked ? '已解锁' : '未解锁'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{ach.desc}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
