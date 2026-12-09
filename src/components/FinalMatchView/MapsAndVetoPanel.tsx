import type { FinalMapResult, FinalMatchSession, MapVetoStep } from '../../types';
import {
  type ScoreboardTabKey,
  getMapHalfSegments,
  getTeamMetaSafe,
} from './finalHelpers';

interface MapsAndVetoPanelProps {
  session: FinalMatchSession;
  selectedScoreboardTab: ScoreboardTabKey;
  onSelectMapTab: (tab: ScoreboardTabKey) => void;
}

const MAP_ACCENT_BAND: Record<string, string> = {
  Mirage: 'from-[#28221a] to-[#191f26]',
  Inferno: 'from-[#291e1c] to-[#191f26]',
  Nuke: 'from-[#1b242d] to-[#191f26]',
  Ancient: 'from-[#1a2621] to-[#191f26]',
  Anubis: 'from-[#27231a] to-[#191f26]',
  Dust2: 'from-[#29231b] to-[#191f26]',
  Vertigo: 'from-[#1d242c] to-[#191f26]',
  Overpass: 'from-[#1d2529] to-[#191f26]',
  Train: 'from-[#1e2329] to-[#191f26]',
  Cache: 'from-[#1d2622] to-[#191f26]',
  Cobblestone: 'from-[#242320] to-[#191f26]',
};

function getVetoActionBadge(step: MapVetoStep): { label: string; className: string } {
  if (step.action === 'ban') {
    return {
      label: 'BAN',
      className: 'border-[var(--border-subtle)] text-[var(--text-secondary)]',
    };
  }
  if (step.action === 'pick') {
    return {
      label: 'PICK',
      className: 'border-[var(--accent-blue)] text-[#6ca6d9]',
    };
  }
  return {
    label: 'DECIDER',
    className: 'border-[var(--accent-gold)] text-[var(--accent-gold)]',
  };
}

export function MapsAndVetoPanel({
  session,
  selectedScoreboardTab,
  onSelectMapTab,
}: MapsAndVetoPanelProps) {
  const teamAMeta = getTeamMetaSafe(session.teamAId);
  const teamBMeta = getTeamMetaSafe(session.teamBId);
  const completedByOrder = new Map<number, FinalMapResult>(
    session.completedMaps.map((m) => [m.order, m]),
  );

  const getPickBadgeText = (pickedBy: string | null): string => {
    if (!pickedBy) return 'DECIDER';
    if (pickedBy === session.teamAId) return `PICK ${teamAMeta.shortName}`;
    if (pickedBy === session.teamBId) return `PICK ${teamBMeta.shortName}`;
    return 'PICK';
  };

  return (
    <section
      aria-label="地图 BP 与单图赛果"
      className="min-w-0 space-y-3"
    >
      {/* Upper Block: HLTV 1-7 Historical Map Veto */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            地图 BP 流程 (<span className="font-num">{session.format}</span>)
          </h2>
          <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
            MAP VETO
          </span>
        </div>

        <ol data-testid="final-veto-list" className="divide-y divide-[var(--border-subtle)]">
          {session.veto.steps.map((step) => {
            const badge = getVetoActionBadge(step);
            return (
              <li
                key={step.step}
                data-veto-step={step.step}
                data-veto-action={step.action}
                className="flex items-center justify-between gap-2 px-3.5 py-1.5 text-[12px]"
              >
                <span className="min-w-0 truncate text-[var(--text-primary)]">{step.text}</span>
                <span
                  translate="no"
                  className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-medium leading-none ${badge.className}`}
                >
                  {badge.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Lower Block: Horizontal Map Result Strips */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            本场地图赛果
          </h2>
          <span className="font-num text-[11px] text-[var(--text-secondary)]">
            已完成 {session.completedMaps.length} / {session.veto.maps.length}
          </span>
        </div>

        <div data-testid="final-maps-list" className="space-y-2 p-3">
          {session.veto.maps.map((vetoMap) => {
            const completed = completedByOrder.get(vetoMap.order);
            const isLive =
              !completed &&
              session.currentMap !== null &&
              session.currentMap.order === vetoMap.order;
            const isUnplayedDecided = !completed && !isLive && session.status === 'completed';

            const status = completed
              ? 'completed'
              : isLive
                ? 'live'
                : isUnplayedDecided
                  ? 'unplayed'
                  : 'upcoming';

            const tabKey: ScoreboardTabKey = `map-${vetoMap.order}`;
            const isSelected = selectedScoreboardTab === tabKey;
            const gradientBand =
              MAP_ACCENT_BAND[vetoMap.map] ?? 'from-[#202832] to-[#191f26]';
            const pickLabel = getPickBadgeText(vetoMap.pickedBy);
            const halves = completed ? getMapHalfSegments(completed) : null;

            const teamAWon = completed ? completed.winnerTeamId === session.teamAId : false;
            const teamBWon = completed ? completed.winnerTeamId === session.teamBId : false;

            const innerContent = (
              <>
                {/* Geometric Map Plate Header Strip */}
                <div
                  className={`flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-gradient-to-r px-3 py-1.5 ${gradientBand}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      translate="no"
                      className="font-num shrink-0 text-[11px] text-[var(--text-secondary)]"
                    >
                      MAP {vetoMap.order}
                    </span>
                    <span
                      translate="no"
                      className="truncate text-[13px] font-semibold tracking-wide text-[var(--text-primary)]"
                    >
                      {vetoMap.map}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isLive ? (
                      <span
                        translate="no"
                        className="font-num border border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#6ca6d9]"
                      >
                        LIVE
                      </span>
                    ) : null}
                    <span
                      translate="no"
                      className={`font-num border px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                        vetoMap.pickedBy === null
                          ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-base)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {pickLabel}
                    </span>
                  </div>
                </div>

                {/* Score & Dual-Color Half Breakdown Row */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 bg-[var(--bg-base)] px-3 py-2">
                  {/* Left Team Total */}
                  <div className="flex items-center gap-2">
                    <span
                      translate="no"
                      className="font-num text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      {teamAMeta.shortName}
                    </span>
                    <span
                      data-map-score-a={completed ? completed.scoreA : isLive ? session.currentMap!.scoreA : ''}
                      className={`font-num text-[15px] font-bold ${
                        completed
                          ? teamAWon
                            ? 'text-[var(--accent-green)]'
                            : 'text-[var(--text-secondary)]'
                          : isLive
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {completed
                        ? completed.scoreA
                        : isLive
                          ? session.currentMap!.scoreA
                          : '--'}
                    </span>
                  </div>

                  {/* Center HLTV Dual-Color Half Scores */}
                  <div className="font-num text-center text-[11px]">
                    {halves ? (
                      <span
                        data-map-halves={`${halves.half1A}:${halves.half1B};${halves.half2A}:${halves.half2B}${halves.hasOvertime ? `;${halves.overtimeA}:${halves.overtimeB}` : ''}`}
                        className="inline-flex flex-wrap items-center justify-center gap-1 text-[var(--text-secondary)]"
                      >
                        <span translate="no" className="text-[var(--text-secondary)]">
                          STATS
                        </span>
                        <span>
                          (
                          <span className="text-[#6ca6d9]">{halves.half1A}</span>
                          <span>:</span>
                          <span className="text-[var(--accent-gold)]">{halves.half1B}</span>
                          <span>; </span>
                          <span className="text-[var(--accent-gold)]">{halves.half2A}</span>
                          <span>:</span>
                          <span className="text-[#6ca6d9]">{halves.half2B}</span>
                          {halves.hasOvertime ? (
                            <>
                              <span>; OT </span>
                              <span className="text-[var(--text-primary)]">
                                {halves.overtimeA}:{halves.overtimeB}
                              </span>
                            </>
                          ) : null}
                          )
                        </span>
                      </span>
                    ) : isLive && session.currentMap ? (
                      session.currentMap.phase === 'half1' ? (
                        <span className="text-[#6ca6d9]">上半场交火中</span>
                      ) : (
                        <span className="text-[var(--text-secondary)]">
                          H1 (<span className="text-[#6ca6d9]">{session.currentMap.half1A}</span>:
                          <span className="text-[var(--accent-gold)]">
                            {session.currentMap.half1B}
                          </span>
                          )
                        </span>
                      )
                    ) : isUnplayedDecided ? (
                      <span className="text-[var(--text-secondary)]">系列赛已决出</span>
                    ) : (
                      <span className="text-[var(--text-secondary)]">待开赛</span>
                    )}
                  </div>

                  {/* Right Team Total */}
                  <div className="flex items-center justify-end gap-2">
                    <span
                      data-map-score-b={completed ? completed.scoreB : isLive ? session.currentMap!.scoreB : ''}
                      className={`font-num text-[15px] font-bold ${
                        completed
                          ? teamBWon
                            ? 'text-[var(--accent-green)]'
                            : 'text-[var(--text-secondary)]'
                          : isLive
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {completed
                        ? completed.scoreB
                        : isLive
                          ? session.currentMap!.scoreB
                          : '--'}
                    </span>
                    <span
                      translate="no"
                      className="font-num text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      {teamBMeta.shortName}
                    </span>
                  </div>
                </div>
              </>
            );

            if (completed) {
              return (
                <button
                  key={vetoMap.order}
                  type="button"
                  data-map-order={vetoMap.order}
                  data-map-name={vetoMap.map}
                  data-map-status={status}
                  aria-pressed={isSelected}
                  onClick={() => onSelectMapTab(tabKey)}
                  className={`block w-full border text-left transition-[border-color,transform] duration-150 active:scale-[0.99] ${
                    isSelected
                      ? 'border-[var(--accent-blue)]'
                      : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {innerContent}
                </button>
              );
            }

            return (
              <div
                key={vetoMap.order}
                data-map-order={vetoMap.order}
                data-map-name={vetoMap.map}
                data-map-status={status}
                className={`border ${
                  isLive
                    ? 'border-[var(--accent-blue)]'
                    : isUnplayedDecided
                      ? 'border-[var(--border-subtle)] opacity-55'
                      : 'border-[var(--border-subtle)]'
                }`}
              >
                {innerContent}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
