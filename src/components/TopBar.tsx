import { useCallback, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { ACHIEVEMENTS } from '../data';
import { useCareerStore, useMetaStore } from '../store';
import type { GameMode } from '../types';
import { playMechanicalTick } from '../utils/sound';
import { HallOfFameModal, WorldlineModal } from './TopBarModals';
import type { WorldlineStatsState } from './useWorldlineStats';

export const GITHUB_REPO_URL = 'https://github.com/DuckBloodJ/cs-career-sim';

interface TopBarProps {
  activeMode: GameMode | null;
  worldlineStats: WorldlineStatsState;
  onBrandClick?: () => void;
}

export function TopBar({ activeMode, worldlineStats, onBrandClick }: TopBarProps) {
  const [openModal, setOpenModal] = useState<'worldline' | 'hof' | null>(null);
  const muted = useCareerStore((s) => s.muted);
  const toggleMuted = useCareerStore((s) => s.toggleMuted);
  const unlockedCount = useMetaStore((s) => s.unlockedAchievementIds.length);
  const handleCloseModal = useCallback(() => setOpenModal(null), []);

  const handleToggleSound = () => {
    const nextMuted = !muted;
    toggleMuted();
    if (!nextMuted) {
      playMechanicalTick(false);
    }
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:border focus:border-[var(--accent-blue)] focus:bg-[var(--bg-panel)] focus:px-3 focus:py-1.5 focus:text-[12px] focus:text-[var(--text-primary)]"
      >
        跳至主内容
      </a>

      <header className="sticky top-0 z-30 flex h-11 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          {onBrandClick ? (
            <button
              type="button"
              onClick={() => {
                playMechanicalTick(muted);
                onBrandClick();
              }}
              aria-label="返回模式选择主页"
              className="flex min-w-0 items-center gap-2 transition-[transform,opacity] duration-150 hover:opacity-85 active:scale-[0.98]"
            >
              <span
                translate="no"
                className="font-num inline-flex h-6 w-6 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wider text-[var(--text-primary)]"
              >
                CS
              </span>
              <span
                translate="no"
                className="hidden truncate text-[13px] font-semibold tracking-wide text-[var(--text-primary)] sm:inline"
              >
                CAREER SIMULATOR
              </span>
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <span
                translate="no"
                className="font-num inline-flex h-6 w-6 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wider text-[var(--text-primary)]"
              >
                CS
              </span>
              <span
                translate="no"
                className="hidden truncate text-[13px] font-semibold tracking-wide text-[var(--text-primary)] sm:inline"
              >
                CAREER SIMULATOR
              </span>
            </div>
          )}
          {activeMode ? (
            <span
              className={`shrink-0 border px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                activeMode === 'steer'
                  ? 'border-[var(--accent-blue)] text-[var(--text-primary)]'
                  : 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
              }`}
            >
              {activeMode === 'steer' ? '掌舵模式' : '天命转盘'}
            </span>
          ) : null}
        </div>

        <nav aria-label="全局功能入口" className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpenModal('worldline')}
            className="inline-flex h-9 items-center gap-1.5 border border-transparent px-2 text-[12px] text-[var(--text-secondary)] transition-[transform,background-color,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M2 8h12M8 2c1.8 1.8 1.8 10.2 0 12M8 2C6.2 3.8 6.2 12.2 8 14" />
            </svg>
            <span className="hidden md:inline">全服世界线</span>
            <span className="md:hidden">世界线</span>
          </button>

          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpenModal('hof')}
            className="inline-flex h-9 items-center gap-1.5 border border-transparent px-2 text-[12px] text-[var(--text-secondary)] transition-[transform,background-color,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M3 3h10v4a5 5 0 0 1-10 0V3Z" />
              <path d="M8 12v2M5.5 14h5" />
            </svg>
            <span className="hidden md:inline">名人堂与图鉴</span>
            <span className="md:hidden">图鉴</span>
            <span className="font-num hidden text-[11px] text-[var(--text-secondary)] lg:inline">
              {unlockedCount}/{ACHIEVEMENTS.length}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={!muted}
            aria-label={muted ? '音效已关闭，点击开启' : '音效已开启，点击静音'}
            onClick={handleToggleSound}
            className="inline-flex h-9 items-center gap-1.5 border border-transparent px-2 text-[12px] text-[var(--text-secondary)] transition-[transform,background-color,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M2.5 6h3l3.5-3v10L5.5 10h-3V6Z" />
              {muted ? (
                <path d="M11 6l3 4M14 6l-3 4" />
              ) : (
                <path d="M11.5 5.5a3.5 3.5 0 0 1 0 5M13.5 3.8a6 6 0 0 1 0 8.4" />
              )}
            </svg>
            <span className="hidden sm:inline">音效: {muted ? '关' : '开'}</span>
            <span className="sm:hidden">{muted ? '静音' : '音效'}</span>
          </button>

          {import.meta.env.DEV ? (
            <a
              href="/admin"
              aria-label="打开本地开发数据管理后台"
              className="inline-flex h-9 items-center gap-1 border border-[var(--accent-gold)]/70 bg-[var(--bg-base)] px-2 text-[12px] font-medium text-[var(--accent-gold)] transition-[transform,background-color,border-color] duration-150 hover:border-[var(--accent-gold)] hover:bg-[var(--bg-elevated)] active:scale-[0.97] sm:h-8"
            >
              <span>数据后台</span>
            </a>
          ) : null}

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            translate="no"
            aria-label="打开 GitHub 开源仓库"
            className="inline-flex h-9 items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-[12px] text-[var(--text-secondary)] transition-[transform,background-color,border-color,color] duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-8"
          >
            <span>GitHub</span>
            <svg
              width="11"
              height="11"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M5 2.5h6.5V9M11.5 2.5 4 10" />
            </svg>
          </a>
        </nav>
      </header>

      <AnimatePresence>
        {openModal === 'worldline' ? (
          <WorldlineModal key="worldline" stats={worldlineStats} onClose={handleCloseModal} />
        ) : null}
        {openModal === 'hof' ? <HallOfFameModal key="hof" onClose={handleCloseModal} /> : null}
      </AnimatePresence>
    </>
  );
}
