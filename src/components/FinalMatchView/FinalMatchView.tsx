import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { type CareerStore, useCareerStore } from '../../store';
import type { FinalTacticalOption } from '../../types';
import {
  playLaunchConfirm,
  playMechanicalTick,
  playReelLock,
  playTeletypePrint,
} from '../../utils/sound';
import { BroadcastHud } from './BroadcastHud';
import { LiveFeedPanel } from './LiveFeedPanel';
import { MapsAndVetoPanel } from './MapsAndVetoPanel';
import { ScoreboardTable } from './ScoreboardTable';
import type { ScoreboardTabKey } from './finalHelpers';

interface FinalMatchViewProps {
  store?: CareerStore;
  initialScoreboardTab?: ScoreboardTabKey;
}

export function FinalMatchView({
  store = useCareerStore,
  initialScoreboardTab = 'all',
}: FinalMatchViewProps) {
  const {
    view,
    career,
    completedFinal,
    skipAnimations,
    muted,
    advanceStep,
    returnFromFinal,
  } = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  const session = career?.activeFinal ?? completedFinal?.finalMatch ?? null;
  const sessionKey = session ? `${session.tournamentId}_${session.year}` : '';

  const [selectedTab, setSelectedTab] = useState<ScoreboardTabKey>(initialScoreboardTab);
  const [trackedKey, setTrackedKey] = useState<string>(sessionKey);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(
    () => career?.modeConfig.mode === 'destiny' && session?.status === 'in_progress',
  );

  // Reset scoreboard tab and playback defaults cleanly when a new Grand Final begins
  if (sessionKey !== trackedKey) {
    setTrackedKey(sessionKey);
    setSelectedTab(initialScoreboardTab);
    setIsAutoPlaying(career?.modeConfig.mode === 'destiny' && session?.status === 'in_progress');
  }

  const stepMatch = useCallback(
    (tacticalChoiceId?: FinalTacticalOption['id']) => {
      const before = store.getState();
      const prevMaps = before.career?.activeFinal?.completedMaps.length ?? 0;

      const res = advanceStep(tacticalChoiceId ? { tacticalChoiceId } : undefined);
      if (!res) return null;

      const after = store.getState();
      const nextSession = after.career?.activeFinal ?? after.completedFinal?.finalMatch ?? null;
      const nextMaps = nextSession?.completedMaps.length ?? prevMaps;

      if (res.kind === 'final_completed') {
        setIsAutoPlaying(false);
        playLaunchConfirm(after.muted);
      } else if (nextSession?.pendingTacticalDecision) {
        setIsAutoPlaying(false);
        playReelLock(after.muted);
      } else if (nextMaps > prevMaps) {
        playReelLock(after.muted);
      } else if (!after.skipAnimations) {
        playTeletypePrint(after.muted);
      }
      return res;
    },
    [advanceStep, store],
  );

  // Live playback loop (auto-pauses on tactical timeout, match completion, or hidden tab)
  useEffect(() => {
    if (
      !isAutoPlaying ||
      view !== 'final' ||
      !session ||
      session.status !== 'in_progress' ||
      session.pendingTacticalDecision !== null
    ) {
      return;
    }

    const delayMs = skipAnimations ? 120 : 620;
    const timer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      stepMatch();
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isAutoPlaying, view, session, skipAnimations, stepMatch]);

  // Resume playback cleanly when returning to browser tab
  useEffect(() => {
    if (!isAutoPlaying || typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.hidden) return;
      const s = store.getState();
      const active = s.career?.activeFinal;
      if (
        s.view === 'final' &&
        active &&
        active.status === 'in_progress' &&
        active.pendingTacticalDecision === null
      ) {
        stepMatch();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isAutoPlaying, stepMatch, store]);

  if (!career || !session) {
    return null;
  }

  const handleToggleAutoPlay = () => {
    setIsAutoPlaying((prev) => !prev);
    playMechanicalTick(muted);
  };

  const handleSkipToResult = () => {
    setIsAutoPlaying(false);
    let guard = 0;
    while (guard < 60) {
      const s = store.getState();
      const active = s.career?.activeFinal;
      if (!active || active.status === 'completed') break;
      const pending = active.pendingTacticalDecision;
      const res = advanceStep(
        pending ? { tacticalChoiceId: pending.options[0]!.id } : undefined,
      );
      if (!res || res.kind === 'final_completed') break;
      guard += 1;
    }
    playLaunchConfirm(store.getState().muted);
  };

  const handleSelectTacticalChoice = (choiceId: FinalTacticalOption['id']) => {
    playMechanicalTick(muted);
    stepMatch(choiceId);
  };

  const handleSelectTab = (tab: ScoreboardTabKey) => {
    setSelectedTab(tab);
    playMechanicalTick(muted);
  };

  const handleReturnToCareer = () => {
    playMechanicalTick(muted);
    returnFromFinal();
  };

  const isCompleted = session.status === 'completed';
  const playerTeamWon = isCompleted && session.winnerTeamId === session.teamAId;
  const mvpLine = session.mvpPlayerId
    ? session.allMapsStats.find((line) => line.playerId === session.mvpPlayerId) ?? null
    : null;
  const playerLine = session.allMapsStats.find((line) => line.isPlayer) ?? null;
  const playerWonMvp = completedFinal?.wonMvp ?? session.mvpPlayerId === career.player.id;
  const playerWonEvp =
    completedFinal?.wonEvp ?? (!playerWonMvp && (playerLine?.rating ?? 0) >= 1.12);

  return (
    <main id="main-content" className="mx-auto max-w-[1200px] space-y-4 px-3 py-4 sm:px-4 sm:py-5">
      {/* TIER 1 (TOP): Broadcast HUD with skewed BO3/BO5 series pips */}
      <BroadcastHud session={session} skipAnimations={skipAnimations} />

      {/* Post-Match Settlement Banner (Champion / Runner-up + FMVP / EVP + Return CTA) */}
      {isCompleted ? (
        <section
          aria-label="决赛赛果结算"
          aria-live="polite"
          data-testid="final-result-banner"
          data-final-outcome={playerTeamWon ? 'champion' : 'runner_up'}
          className={`flex flex-col justify-between gap-3 border bg-[var(--bg-elevated)] px-4 py-3.5 sm:flex-row sm:items-center ${
            playerTeamWon ? 'border-[var(--accent-gold)]' : 'border-[var(--border-strong)]'
          }`}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                translate="no"
                className={`font-num border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                  playerTeamWon
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-strong)] text-[var(--text-primary)]'
                }`}
              >
                {playerTeamWon ? 'CHAMPION' : 'RUNNER-UP'}
              </span>
              {playerWonMvp ? (
                <span
                  translate="no"
                  className="font-num border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#12161b]"
                >
                  FMVP
                </span>
              ) : playerWonEvp ? (
                <span
                  translate="no"
                  className="font-num border border-[var(--accent-blue)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#6ca6d9]"
                >
                  EVP
                </span>
              ) : null}
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                {playerTeamWon
                  ? `${session.teamAName} 夺得 ${session.tournamentName} 总冠军`
                  : `${session.teamAName} 收获 ${session.tournamentName} 亚军`}
              </h2>
            </div>

            <p className="font-num text-[12px] leading-relaxed text-[var(--text-secondary)]">
              总比分 {session.seriesScoreA} : {session.seriesScoreB}
              {mvpLine
                ? ` · 决赛 FMVP: ${mvpLine.name} (Rating ${mvpLine.rating.toFixed(2)})`
                : ''}
              {playerLine
                ? ` · 你的全场数据: ${playerLine.kills}-${playerLine.deaths} / Rating ${playerLine.rating.toFixed(2)}`
                : ''}
            </p>
          </div>

          <button
            type="button"
            data-testid="final-return-button"
            onClick={handleReturnToCareer}
            className={`h-10 shrink-0 border px-4 text-[12px] font-semibold transition-[transform,background-color,opacity] duration-150 active:scale-[0.97] sm:h-9 ${
              playerTeamWon
                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[#12161b] hover:opacity-90'
                : 'border-[var(--accent-blue)] bg-[#2e689b] text-white hover:bg-[var(--accent-blue)]'
            }`}
          >
            返回生涯主界面
          </button>
        </section>
      ) : null}

      {/* TIER 2 (MIDDLE): Left HLTV Maps & Veto | Right Live Play-by-Play & Tactics */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <MapsAndVetoPanel
          session={session}
          selectedScoreboardTab={selectedTab}
          onSelectMapTab={handleSelectTab}
        />

        <LiveFeedPanel
          session={session}
          isPlayerIGL={career.player.isIGL}
          isAutoPlaying={isAutoPlaying}
          skipAnimations={skipAnimations}
          onStep={() => stepMatch()}
          onToggleAutoPlay={handleToggleAutoPlay}
          onSkipToResult={handleSkipToResult}
          onSelectTacticalChoice={handleSelectTacticalChoice}
        />
      </div>

      {/* TIER 3 (BOTTOM): Full-Width HLTV 10-Player Scoreboard */}
      <ScoreboardTable
        session={session}
        playerRealName={career.player.realName}
        selectedTab={selectedTab}
        onSelectTab={handleSelectTab}
      />
    </main>
  );
}
