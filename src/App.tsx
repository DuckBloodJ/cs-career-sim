import { useState } from 'react';
import { CareerView, FinalMatchView, SetupView, TopBar, useWorldlineStats } from './components';
import { useCareerStore } from './store';
import type { GameMode } from './types';

export function App() {
  const [setupMode, setSetupMode] = useState<GameMode>('steer');
  const view = useCareerStore((s) => s.view);
  const career = useCareerStore((s) => s.career);
  const completedFinal = useCareerStore((s) => s.completedFinal);
  const summary = useCareerStore((s) => s.summary);
  const resetCareer = useCareerStore((s) => s.resetCareer);
  const worldlineStats = useWorldlineStats();

  const activeMode: GameMode = career ? career.modeConfig.mode : setupMode;

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <TopBar activeMode={activeMode} worldlineStats={worldlineStats} />

      {view === 'setup' ? (
        <SetupView mode={setupMode} onModeChange={setSetupMode} worldlineStats={worldlineStats} />
      ) : view === 'career' && career ? (
        <CareerView />
      ) : view === 'final' && career && (career.activeFinal || completedFinal) ? (
        <FinalMatchView />
      ) : (
        /* Interim Career Summary bridge until Phase 9 ships canvas-design SummaryView & PNG export */
        <main id="main-content" className="mx-auto max-w-4xl px-4 py-6">
          <section className="border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span
                  translate="no"
                  className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]"
                >
                  {summary?.seal ?? 'CAREER COMPLETE'}
                </span>
                <h1 className="mt-2 text-[20px] font-semibold text-[var(--text-primary)]">
                  {career ? `${career.player.id} 生涯结算档案` : '职业生涯结算'}
                </h1>
              </div>
              <button
                type="button"
                onClick={resetCareer}
                className="h-9 border border-[var(--accent-blue)] bg-[#2e689b] px-4 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97]"
              >
                重开新的一局
              </button>
            </div>

            {summary ? (
              <>
                <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                    <dt className="text-[11px] text-[var(--text-secondary)]">生涯均分</dt>
                    <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--text-primary)]">
                      {summary.careerAvgRating.toFixed(2)}
                    </dd>
                  </div>
                  <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                    <dt className="text-[11px] text-[var(--text-secondary)]">Major / S 冠</dt>
                    <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--accent-gold)]">
                      {summary.majorTitles} / {summary.t1Titles}
                    </dd>
                  </div>
                  <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                    <dt className="text-[11px] text-[var(--text-secondary)]">HLTV 最高</dt>
                    <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--text-primary)]">
                      {summary.bestHltvRank !== null ? `#${summary.bestHltvRank}` : '--'}
                    </dd>
                  </div>
                  <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                    <dt className="text-[11px] text-[var(--text-secondary)]">综合荣誉分</dt>
                    <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--accent-gold)]">
                      {summary.honorScore.toFixed(1)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 border-l border-[var(--border-strong)] pl-3 text-[12px] text-[var(--text-secondary)]">
                  <span className="font-num mr-1.5 text-[11px] text-[var(--text-primary)]">
                    {summary.epitaph.prefix}
                  </span>
                  {summary.epitaph.text}
                </p>
              </>
            ) : null}
          </section>
        </main>
      )}
    </div>
  );
}
