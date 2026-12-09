import { useState } from 'react';
import { SetupView, TopBar, useWorldlineStats } from './components';
import { getTeamById } from './engine';
import { useCareerStore } from './store';
import type { GameMode } from './types';

export function App() {
  const [setupMode, setSetupMode] = useState<GameMode>('steer');
  const view = useCareerStore((s) => s.view);
  const career = useCareerStore((s) => s.career);
  const resetCareer = useCareerStore((s) => s.resetCareer);
  const worldlineStats = useWorldlineStats();

  const activeMode: GameMode = career ? career.modeConfig.mode : setupMode;
  const activeTeamName = career ? getTeamById(career.currentTeamId).name : '';

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <TopBar activeMode={activeMode} worldlineStats={worldlineStats} />

      {view === 'setup' ? (
        <SetupView mode={setupMode} onModeChange={setSetupMode} worldlineStats={worldlineStats} />
      ) : (
        <main id="main-content" className="mx-auto max-w-4xl px-4 py-6">
          <section className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                {career ? (
                  <span
                    translate="no"
                    className="font-num border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                  >
                    {career.player.countryCode}
                  </span>
                ) : null}
                <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
                  {career ? career.player.id : '生涯进行中'}
                </h1>
              </div>
              <button
                type="button"
                onClick={resetCareer}
                className="border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] text-[var(--text-primary)] transition-[transform,border-color] duration-150 hover:border-[var(--accent-blue)] active:scale-[0.97]"
              >
                返回建档页面
              </button>
            </div>
            {career ? (
              <dl className="mt-4 grid grid-cols-2 gap-3 text-[12px] sm:grid-cols-4">
                <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                  <dt className="text-[11px] text-[var(--text-secondary)]">首发战队</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">{activeTeamName}</dd>
                </div>
                <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                  <dt className="text-[11px] text-[var(--text-secondary)]">出道年份</dt>
                  <dd className="font-num mt-1 font-semibold text-[var(--text-primary)]">
                    {career.player.debutYear}
                  </dd>
                </div>
                <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                  <dt className="text-[11px] text-[var(--text-secondary)]">攻防位置</dt>
                  <dd translate="no" className="font-num mt-1 font-semibold text-[var(--text-primary)]">
                    {career.player.tRole} / {career.player.ctRole}
                    {career.player.isIGL ? ' (IGL)' : ''}
                  </dd>
                </div>
                <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                  <dt className="text-[11px] text-[var(--text-secondary)]">已选天赋</dt>
                  <dd className="font-num mt-1 font-semibold text-[var(--text-primary)]">
                    {career.player.talentIds.length} 项
                  </dd>
                </div>
              </dl>
            ) : null}
          </section>
        </main>
      )}
    </div>
  );
}
