import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { FinalMatchSession } from '../../types';
import {
  buildBroadcastDisplay,
  getSeriesPipCount,
  getTeamMetaSafe,
} from './finalHelpers';

interface BroadcastHudProps {
  session: FinalMatchSession;
  skipAnimations: boolean;
}

interface SeriesPipsProps {
  side: 'teamA' | 'teamB';
  teamName: string;
  count: number;
  wins: number;
  fillColorClass: string;
  litBorderClass: string;
  instant: boolean;
  align: 'left' | 'right';
}

function SeriesPips({
  side,
  teamName,
  count,
  wins,
  fillColorClass,
  litBorderClass,
  instant,
  align,
}: SeriesPipsProps) {
  const indices = Array.from({ length: count }, (_, idx) => idx);

  return (
    <div
      role="group"
      aria-label={`${teamName} 系列赛局分 ${wins} / ${count}`}
      data-testid={`series-pips-${side}`}
      className={`mt-2 flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : 'justify-start'}`}
    >
      {indices.map((idx) => {
        // Right side fills from inside-out (closest to center scoreboard lights up first)
        const orderFromCenter = align === 'right' ? count - 1 - idx : idx;
        const isLit = orderFromCenter < wins;

        const hiddenClip = align === 'right' ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';

        return (
          <span
            key={`${side}_pip_${idx}`}
            data-series-pip={side}
            data-pip-index={idx}
            data-lit={isLit ? 'true' : 'false'}
            style={{ transform: 'skewX(-20deg)' }}
            className={`relative block h-3 w-7 overflow-hidden border transition-[border-color] duration-200 sm:h-3.5 sm:w-9 ${
              isLit ? litBorderClass : 'border-[var(--border-strong)] bg-transparent'
            }`}
          >
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                clipPath: isLit ? 'inset(0 0% 0 0%)' : hiddenClip,
                opacity: isLit ? 1 : 0,
              }}
              transition={
                instant
                  ? { duration: 0 }
                  : { duration: 0.24, ease: [0.23, 1, 0.32, 1] }
              }
              className={`absolute inset-0 block ${fillColorClass}`}
            />
          </span>
        );
      })}
    </div>
  );
}

export function BroadcastHud({ session, skipAnimations }: BroadcastHudProps) {
  const shouldReduceMotion = useReducedMotion();
  const instant = skipAnimations || Boolean(shouldReduceMotion);

  const pipCount = getSeriesPipCount(session.format);
  const display = buildBroadcastDisplay(session);
  const teamAMeta = getTeamMetaSafe(session.teamAId);
  const teamBMeta = getTeamMetaSafe(session.teamBId);

  const teamAWonSeries = session.status === 'completed' && session.winnerTeamId === session.teamAId;
  const teamBWonSeries = session.status === 'completed' && session.winnerTeamId === session.teamBId;

  const scoreKey = `${display.statusTag}_${display.scoreA}_${display.scoreB}_${session.currentMapIndex}`;

  return (
    <section
      aria-label="顶级大赛决赛转播比分板"
      data-testid="final-broadcast-hud"
      data-final-format={session.format}
      className="border border-[var(--border-strong)] bg-[var(--bg-panel)]"
    >
      {/* Top Broadcast Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            translate="no"
            className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
              display.isCompleted
                ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                : display.isLiveMap
                  ? 'border-[var(--accent-blue)] text-[#6ca6d9]'
                  : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
            }`}
          >
            {display.statusTag}
          </span>
          <h1 className="truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
            {session.tournamentName}
          </h1>
        </div>

        <div className="font-num flex shrink-0 items-center gap-2 text-[11px] text-[var(--text-secondary)]">
          <span
            translate="no"
            className="border border-[var(--accent-gold)]/70 px-1.5 py-0.5 font-semibold leading-none text-[var(--accent-gold)]"
          >
            {session.format} GRAND FINAL
          </span>
          <span translate="no">{session.gameVersion === 'CS2' ? 'CS2' : 'CS:GO'}</span>
          <span>{session.year}</span>
        </div>
      </div>

      {/* Main Three-Column Broadcast Scoreboard */}
      <div className="grid grid-cols-1 items-center gap-4 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-6">
        {/* Left Team (Player Side) */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              translate="no"
              className="font-num shrink-0 border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-primary)]"
            >
              {teamAMeta.countryCode}
            </span>
            <span
              className={`truncate text-[20px] font-semibold leading-tight ${
                teamAWonSeries ? 'text-[var(--accent-gold)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {session.teamAName}
            </span>
            <span
              translate="no"
              className="font-num shrink-0 border border-[var(--accent-blue)] px-1 py-0.5 text-[11px] font-medium leading-none text-[#6ca6d9]"
            >
              YOU
            </span>
          </div>

          <SeriesPips
            side="teamA"
            teamName={session.teamAName}
            count={pipCount}
            wins={session.seriesScoreA}
            fillColorClass={teamAWonSeries ? 'bg-[var(--accent-gold)]' : 'bg-[var(--accent-blue)]'}
            litBorderClass={
              teamAWonSeries ? 'border-[var(--accent-gold)]' : 'border-[var(--accent-blue)]'
            }
            instant={instant}
            align="left"
          />
        </div>

        {/* Center Live Map / Series Score */}
        <div className="flex flex-col items-center border-y border-[var(--border-subtle)] py-3 text-center md:min-w-[240px] md:border-x md:border-y-0 md:px-6 md:py-1">
          <div className="relative flex min-h-[42px] items-center justify-center" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={scoreKey}
                initial={instant ? false : { opacity: 0.4, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={instant ? undefined : { opacity: 0.4, y: 4 }}
                transition={
                  instant
                    ? { duration: 0 }
                    : { duration: 0.16, ease: [0.23, 1, 0.32, 1] }
                }
                data-testid="broadcast-center-score"
                className="font-num flex items-baseline gap-3 text-[32px] font-bold leading-none tracking-tight sm:text-[36px]"
              >
                <span
                  className={
                    display.scoreA > display.scoreB
                      ? 'text-[var(--accent-gold)]'
                      : 'text-[var(--text-primary)]'
                  }
                >
                  {display.scoreA}
                </span>
                <span className="text-[20px] font-normal text-[var(--text-secondary)]">:</span>
                <span
                  className={
                    display.scoreB > display.scoreA
                      ? 'text-[var(--accent-gold)]'
                      : 'text-[var(--text-primary)]'
                  }
                >
                  {display.scoreB}
                </span>
              </motion.div>
            </AnimatePresence>
          </div>

          <p className="font-num mt-1.5 text-[12px] font-medium text-[var(--text-primary)]">
            {display.subtitle}
          </p>

          <p className="font-num mt-0.5 text-[11px] text-[var(--text-secondary)]">
            系列赛大比分 {session.seriesScoreA} : {session.seriesScoreB} ({session.format} · 先胜{' '}
            {session.mapsToWin} 图)
          </p>
        </div>

        {/* Right Team (Opponent Side) */}
        <div className="min-w-0 text-right">
          <div className="flex items-center justify-end gap-2">
            <span
              className={`truncate text-[20px] font-semibold leading-tight ${
                teamBWonSeries ? 'text-[var(--accent-gold)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {session.teamBName}
            </span>
            <span
              translate="no"
              className="font-num shrink-0 border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-primary)]"
            >
              {teamBMeta.countryCode}
            </span>
          </div>

          <SeriesPips
            side="teamB"
            teamName={session.teamBName}
            count={pipCount}
            wins={session.seriesScoreB}
            fillColorClass="bg-[var(--accent-gold)]"
            litBorderClass="border-[var(--accent-gold)]"
            instant={instant}
            align="right"
          />
        </div>
      </div>
    </section>
  );
}
