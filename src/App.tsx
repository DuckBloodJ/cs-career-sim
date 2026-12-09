import { useState } from 'react';
import {
  CareerView,
  FinalMatchView,
  SetupView,
  SummaryView,
  TopBar,
  useWorldlineSessionSync,
  useWorldlineStats,
} from './components';
import { useCareerStore } from './store';
import type { GameMode } from './types';

export function App() {
  const [setupMode, setSetupMode] = useState<GameMode>('steer');
  const view = useCareerStore((s) => s.view);
  const career = useCareerStore((s) => s.career);
  const completedFinal = useCareerStore((s) => s.completedFinal);
  const summary = useCareerStore((s) => s.summary);
  const { applySnapshot, ...worldlineStats } = useWorldlineStats();
  useWorldlineSessionSync(applySnapshot);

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
      ) : view === 'summary' && career && summary ? (
        <SummaryView worldlineStats={worldlineStats} />
      ) : (
        <SetupView mode={setupMode} onModeChange={setSetupMode} worldlineStats={worldlineStats} />
      )}
    </div>
  );
}
