import { Suspense, lazy } from 'react';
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

// Strictly tree-shaken out of production builds when import.meta.env.DEV is false
const LazyAdminView = import.meta.env.DEV
  ? lazy(() => import('./components/AdminView').then((m) => ({ default: m.AdminView })))
  : null;

function isDevAdminRoute(): boolean {
  return (
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    /^\/admin\/?$/.test(window.location.pathname)
  );
}

function SimulatorApp() {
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

export function App() {
  if (LazyAdminView && isDevAdminRoute()) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[var(--bg-base)] text-[13px] text-[var(--text-secondary)]">
            正在加载本地数据后台…
          </div>
        }
      >
        <LazyAdminView />
      </Suspense>
    );
  }

  return <SimulatorApp />;
}
