import {
  CareerView,
  FinalMatchView,
  RouletteSetupView,
  SetupView,
  SummaryView,
  TopBar,
  WelcomeView,
  useWorldlineSessionSync,
  useWorldlineStats,
} from './components';
import { useCareerStore } from './store';
import type { GameMode } from './types';

export function App() {
  const view = useCareerStore((s) => s.view);
  const selectedMode = useCareerStore((s) => s.selectedMode);
  const career = useCareerStore((s) => s.career);
  const completedFinal = useCareerStore((s) => s.completedFinal);
  const summary = useCareerStore((s) => s.summary);
  const enterSetup = useCareerStore((s) => s.enterSetup);
  const returnToWelcome = useCareerStore((s) => s.returnToWelcome);

  const { applySnapshot, ...worldlineStats } = useWorldlineStats();
  useWorldlineSessionSync(applySnapshot);

  const activeMode: GameMode | null = career
    ? career.modeConfig.mode
    : view === 'welcome'
      ? null
      : selectedMode;

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <TopBar
        activeMode={activeMode}
        worldlineStats={worldlineStats}
        onBrandClick={view === 'setup' ? returnToWelcome : undefined}
      />

      {view === 'welcome' ? (
        <WelcomeView worldlineStats={worldlineStats} onSelectMode={enterSetup} />
      ) : view === 'setup' ? (
        selectedMode === 'destiny' ? (
          <RouletteSetupView
            onBack={returnToWelcome}
            onSwitchToSteer={() => enterSetup('steer')}
          />
        ) : (
          <SetupView
            onBack={returnToWelcome}
            onSwitchToRoulette={() => enterSetup('destiny')}
          />
        )
      ) : view === 'career' && career ? (
        <CareerView />
      ) : view === 'final' && career && (career.activeFinal || completedFinal) ? (
        <FinalMatchView />
      ) : view === 'summary' && career && summary ? (
        <SummaryView worldlineStats={worldlineStats} />
      ) : (
        <WelcomeView worldlineStats={worldlineStats} onSelectMode={enterSetup} />
      )}
    </div>
  );
}
