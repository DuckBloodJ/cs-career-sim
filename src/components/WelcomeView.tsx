import { useCareerStore } from '../store';
import type { GameMode } from '../types';
import { playMechanicalTick } from '../utils/sound';
import type { WorldlineStatsState } from './useWorldlineStats';

interface WelcomeViewProps {
  worldlineStats: WorldlineStatsState;
  onSelectMode: (mode: GameMode) => void;
}

const NUMBER_FMT = new Intl.NumberFormat('zh-CN');

const STEER_TAGS = ['自建档案', '十连选三', '60 点六维', '赛点掌舵'] as const;
const ROULETTE_TAGS = ['命运滚轮', '随机出道', '自动推演', '转盘抉择'] as const;

export function WelcomeView({ worldlineStats, onSelectMode }: WelcomeViewProps) {
  const muted = useCareerStore((s) => s.muted);
  const isOnline = worldlineStats.status === 'online' && worldlineStats.data !== null;

  const handleChoose = (mode: GameMode) => {
    playMechanicalTick(muted);
    onSelectMode(mode);
  };

  return (
    <main
      id="main-content"
      className="relative flex min-h-[calc(100vh-44px)] items-center justify-center overflow-x-clip px-3 py-8 sm:px-6 sm:py-12"
    >
      {/* Subtle broadcast tactical grid framing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(42,51,63,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(42,51,63,0.22) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <div className="relative z-10 w-full max-w-[920px] border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        {/* Corner registration marks */}
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute -left-px -top-px text-[var(--accent-blue)]"
        >
          <path d="M0 12V0H12" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute -right-px -top-px text-[var(--accent-gold)]"
        >
          <path d="M12 12V0H0" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute -bottom-px -left-px text-[var(--border-strong)]"
        >
          <path d="M0 0V12H12" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute -bottom-px -right-px text-[var(--border-strong)]"
        >
          <path d="M12 0V12H0" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>

        {/* Broadcast header bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              translate="no"
              className="font-num border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
            >
              2014–2027
            </span>
            <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
              CS:GO / CS2
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-num text-[11px] text-[var(--text-secondary)]">
              {isOnline
                ? `全服 ${NUMBER_FMT.format(worldlineStats.data!.totalCareers)} 局`
                : '14 赛季史实赛历'}
            </span>
            <span
              translate="no"
              className={`font-num border px-1.5 py-0.5 text-[11px] leading-none ${
                isOnline
                  ? 'border-[var(--accent-green)] text-[var(--accent-green)]'
                  : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
              }`}
            >
              {isOnline ? 'LIVE' : 'LOCAL'}
            </span>
          </div>
        </div>

        {/* Hero Title & Dual Mode Launchpad */}
        <div className="space-y-6 p-5 sm:p-8">
          <div className="space-y-1.5">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[var(--text-primary)] [text-wrap:balance] sm:text-[34px]">
              <span translate="no">CS</span> 职业生涯模拟器
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              选择模拟模式，开启你的职业赛场档案
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Steer Mode Card */}
            <button
              type="button"
              data-testid="welcome-mode-steer"
              onClick={() => handleChoose('steer')}
              className="group flex flex-col justify-between border border-[var(--border-strong)] border-t-2 border-t-[var(--accent-blue)] bg-[var(--bg-base)] p-5 text-left transition-[transform,border-color,background-color] duration-150 hover:border-[var(--accent-blue)] hover:bg-[var(--bg-elevated)] active:scale-[0.985]"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--accent-blue)] bg-[var(--bg-panel)] text-[#6ca6d9]">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <circle cx="8" cy="8" r="5" />
                        <path d="M8 1.5V4.5M8 11.5V14.5M1.5 8H4.5M11.5 8H14.5" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[20px] font-bold leading-tight text-[var(--text-primary)]">
                        掌舵模式
                      </span>
                    </div>
                  </div>
                  <span
                    translate="no"
                    className="font-num shrink-0 border border-[var(--accent-blue)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#6ca6d9]"
                  >
                    STEER
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {STEER_TAGS.map((tag) => (
                    <span
                      key={tag}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  自由构筑与关键抉择
                </span>
                <span className="border border-[var(--accent-blue)] bg-[#2e689b] px-3 py-1.5 text-[12px] font-semibold text-white transition-[background-color] duration-150 group-hover:bg-[var(--accent-blue)]">
                  进入建档
                </span>
              </div>
            </button>

            {/* Destiny Roulette Mode Card */}
            <button
              type="button"
              data-testid="welcome-mode-destiny"
              onClick={() => handleChoose('destiny')}
              className="group flex flex-col justify-between border border-[var(--border-strong)] border-t-2 border-t-[var(--accent-gold)] bg-[var(--bg-base)] p-5 text-left transition-[transform,border-color,background-color] duration-150 hover:border-[var(--accent-gold)] hover:bg-[var(--bg-elevated)] active:scale-[0.985]"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--accent-gold)] bg-[var(--bg-panel)] text-[var(--accent-gold)]">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <rect x="2" y="3" width="12" height="10" />
                        <path d="M5.5 3V13M10.5 3V13M2 8H14" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[20px] font-bold leading-tight text-[var(--text-primary)]">
                        天命转盘模式
                      </span>
                    </div>
                  </div>
                  <span
                    translate="no"
                    className="font-num shrink-0 border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
                  >
                    ROULETTE
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {ROULETTE_TAGS.map((tag) => (
                    <span
                      key={tag}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  转盘随机开局与命运分支
                </span>
                <span className="border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-3 py-1.5 text-[12px] font-semibold text-[#12161b] transition-[opacity] duration-150 group-hover:opacity-90">
                  进入转盘
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
