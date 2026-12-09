import { useRef } from 'react';
import type { FinalMatchSession } from '../../types';
import { getRatingColorClass } from '../CareerView/careerHelpers';
import {
  type ScoreboardDisplayRow,
  type ScoreboardTabKey,
  buildScoreboardDataset,
  buildScoreboardTabs,
  formatRoundSwing,
  getSwingColorClass,
  getTeamMetaSafe,
} from './finalHelpers';

interface ScoreboardTableProps {
  session: FinalMatchSession;
  playerRealName?: string;
  selectedTab: ScoreboardTabKey;
  onSelectTab: (tab: ScoreboardTabKey) => void;
}

interface TeamTableBlockProps {
  side: 'teamA' | 'teamB';
  teamName: string;
  countryCode: string;
  scoreLabel: string;
  rows: readonly ScoreboardDisplayRow[];
  isPendingStats: boolean;
  mvpPlayerId: string | null;
  playerRealName?: string;
  accentHeaderClass: string;
}

function TeamTableBlock({
  side,
  teamName,
  countryCode,
  scoreLabel,
  rows,
  isPendingStats,
  mvpPlayerId,
  playerRealName,
  accentHeaderClass,
}: TeamTableBlockProps) {
  return (
    <div
      data-testid={`scoreboard-block-${side}`}
      className="border border-[var(--border-subtle)] bg-[var(--bg-base)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            translate="no"
            className="font-num shrink-0 border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-primary)]"
          >
            {countryCode}
          </span>
          <h3 className={`truncate text-[13px] font-semibold ${accentHeaderClass}`}>{teamName}</h3>
        </div>
        <span className="font-num shrink-0 text-[13px] font-bold text-[var(--text-primary)]">
          {scoreLabel}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-left">
          <caption className="sr-only">{teamName} 五人技术统计表</caption>
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              <th scope="col" className="px-3.5 py-2">
                选手
              </th>
              <th scope="col" className="font-num w-[84px] px-3 py-2 text-right">
                K-D
              </th>
              <th scope="col" className="font-num w-[96px] px-3 py-2 text-right">
                Swing
              </th>
              <th scope="col" className="font-num w-[76px] px-3 py-2 text-right">
                ADR
              </th>
              <th scope="col" className="font-num w-[80px] px-3 py-2 text-right">
                KAST
              </th>
              <th scope="col" className="font-num w-[80px] px-3.5 py-2 text-right">
                Rating
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] text-[12px]">
            {rows.map((row) => {
              const isMvp = !isPendingStats && mvpPlayerId === row.playerId;

              return (
                <tr
                  key={row.playerId}
                  data-scoreboard-team={side}
                  data-scoreboard-player={row.playerId}
                  data-is-player={row.isPlayer ? 'true' : 'false'}
                  className={
                    row.isPlayer
                      ? 'bg-[var(--accent-blue)]/15'
                      : 'bg-[var(--bg-base)] hover:bg-[var(--bg-panel)]/70'
                  }
                >
                  <td
                    className={`px-3.5 py-2 ${
                      row.isPlayer ? 'border-l-2 border-l-[var(--accent-blue)]' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        translate="no"
                        className="font-num shrink-0 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-1 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]"
                      >
                        {row.countryCode}
                      </span>
                      <span
                        className={`truncate font-medium ${
                          row.isPlayer ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {row.name}
                      </span>
                      {row.isPlayer && playerRealName ? (
                        <span className="hidden truncate text-[11px] text-[var(--text-secondary)] sm:inline">
                          ({playerRealName})
                        </span>
                      ) : null}
                      {row.isPlayer ? (
                        <span
                          translate="no"
                          className="font-num shrink-0 border border-[var(--accent-blue)] px-1 py-0.5 text-[11px] font-semibold leading-none text-[#6ca6d9]"
                        >
                          YOU
                        </span>
                      ) : null}
                      {isMvp ? (
                        <span
                          translate="no"
                          className="font-num shrink-0 border border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 px-1 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
                        >
                          FMVP
                        </span>
                      ) : null}
                    </div>
                  </td>

                  <td
                    data-col="kd"
                    className="font-num px-3 py-2 text-right text-[var(--text-primary)]"
                  >
                    {row.hasStats ? `${row.kills}-${row.deaths}` : '--'}
                  </td>

                  <td
                    data-col="swing"
                    className={`font-num px-3 py-2 text-right font-medium ${
                      row.hasStats ? getSwingColorClass(row.roundSwing) : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {row.hasStats ? formatRoundSwing(row.roundSwing) : '--'}
                  </td>

                  <td
                    data-col="adr"
                    className="font-num px-3 py-2 text-right text-[var(--text-primary)]"
                  >
                    {row.hasStats ? row.adr.toFixed(1) : '--'}
                  </td>

                  <td
                    data-col="kast"
                    className="font-num px-3 py-2 text-right text-[var(--text-primary)]"
                  >
                    {row.hasStats ? `${row.kast.toFixed(1)}%` : '--'}
                  </td>

                  <td
                    data-col="rating"
                    className={`font-num px-3.5 py-2 text-right font-semibold ${
                      row.hasStats ? getRatingColorClass(row.rating) : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {row.hasStats ? row.rating.toFixed(2) : '--'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ScoreboardTable({
  session,
  playerRealName,
  selectedTab,
  onSelectTab,
}: ScoreboardTableProps) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tabs = buildScoreboardTabs(session);
  const effectiveTab: ScoreboardTabKey = tabs.some((t) => t.key === selectedTab)
    ? selectedTab
    : 'all';
  const dataset = buildScoreboardDataset(session, effectiveTab);
  const teamAMeta = getTeamMetaSafe(session.teamAId);
  const teamBMeta = getTeamMetaSafe(session.teamBId);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((t) => t.key === effectiveTab);
    if (idx === -1) return;

    let targetIdx: number | null = null;
    if (event.key === 'ArrowLeft') {
      targetIdx = idx > 0 ? idx - 1 : tabs.length - 1;
    } else if (event.key === 'ArrowRight') {
      targetIdx = idx < tabs.length - 1 ? idx + 1 : 0;
    } else if (event.key === 'Home') {
      targetIdx = 0;
    } else if (event.key === 'End') {
      targetIdx = tabs.length - 1;
    }

    if (targetIdx !== null) {
      event.preventDefault();
      const target = tabs[targetIdx];
      if (target) {
        onSelectTab(target.key);
        tabRefs.current[target.key]?.focus();
      }
    }
  };

  return (
    <section
      aria-label="十人全场数据面板"
      data-testid="final-scoreboard-section"
      className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      {/* Tab Filter Bar: Section Heading + All maps + Completed Single Maps */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5">
        <div className="flex min-w-0 items-center gap-3 overflow-x-auto">
          <h2 className="shrink-0 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            10 人数据面板
          </h2>
          <div
            role="tablist"
            aria-label="技术统计地图筛选"
            onKeyDown={handleTabKeyDown}
            className="flex items-stretch"
          >
          {tabs.map((tab) => {
            const isSelected = tab.key === effectiveTab;
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[tab.key] = el;
                }}
                id={`scoreboard-tab-${tab.key}`}
                type="button"
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                aria-controls="scoreboard-tabpanel"
                data-scoreboard-tab={tab.key}
                onClick={() => onSelectTab(tab.key)}
                className={`font-num flex min-h-[40px] shrink-0 items-center border-b-2 px-3 py-2 text-[12px] transition-[color,border-color,background-color] duration-150 ${
                  isSelected
                    ? 'border-b-[var(--accent-blue)] bg-[var(--bg-panel)] font-semibold text-[var(--text-primary)]'
                    : 'border-b-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
          </div>
        </div>

        <span className="font-num py-1.5 text-[11px] text-[var(--text-secondary)]">
          {dataset.contextLabel}
        </span>
      </div>

      {/* Stacked 5 + 5 Team Scoreboards */}
      <div
        id="scoreboard-tabpanel"
        role="tabpanel"
        aria-labelledby={`scoreboard-tab-${effectiveTab}`}
        data-active-scoreboard-tab={effectiveTab}
        className="space-y-3 p-3.5"
      >
        <TeamTableBlock
          side="teamA"
          teamName={session.teamAName}
          countryCode={teamAMeta.countryCode}
          scoreLabel={dataset.scoreLabelA}
          rows={dataset.teamA}
          isPendingStats={dataset.isPendingStats}
          mvpPlayerId={session.mvpPlayerId}
          playerRealName={playerRealName}
          accentHeaderClass="text-[#6ca6d9]"
        />

        <TeamTableBlock
          side="teamB"
          teamName={session.teamBName}
          countryCode={teamBMeta.countryCode}
          scoreLabel={dataset.scoreLabelB}
          rows={dataset.teamB}
          isPendingStats={dataset.isPendingStats}
          mvpPlayerId={session.mvpPlayerId}
          accentHeaderClass="text-[var(--accent-gold)]"
        />
      </div>
    </section>
  );
}
