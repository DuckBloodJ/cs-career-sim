import { useState } from 'react';
import { getTeamById } from '../../engine';
import type { CareerState, HltvAnnualResult } from '../../types';
import { CountryFlag } from '../CountryFlag';
import { PlayerSilhouette } from '../PlayerSilhouette';
import { RadarChart } from '../RadarChart';
import { TeamLogo } from '../TeamLogo';
import {
  computeSidebarMetrics,
  getRatingColorClass,
  resolveHiddenTraits,
  resolvePlayerTalents,
} from './careerHelpers';

interface PlayerSidebarProps {
  career: CareerState;
  hltvHistory: readonly HltvAnnualResult[];
}

export function PlayerSidebar({ career, hltvHistory }: PlayerSidebarProps) {
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(true);
  const { player } = career;
  const team = getTeamById(career.currentTeamId);
  const metrics = computeSidebarMetrics(career, hltvHistory);
  const hiddenTraits = resolveHiddenTraits(player);
  const talents = resolvePlayerTalents(player.talentIds);

  return (
    <aside
      aria-label="选手实时档案"
      className="min-w-0 border border-[var(--border-subtle)] bg-[var(--bg-panel)] lg:sticky lg:top-14"
    >
      {/* Identity Header */}
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <PlayerSilhouette variant="slate" size={52} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <CountryFlag code={player.countryCode} size="sm" />
                <h1 className="truncate text-[20px] font-semibold leading-tight text-[var(--text-primary)] [text-wrap:balance]">
                  {player.id}
                </h1>
              </div>
              {player.realName ? (
                <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                  {player.realName}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-expanded={mobileDetailsOpen}
            aria-controls="player-sidebar-details"
            onClick={() => setMobileDetailsOpen((prev) => !prev)}
            className="inline-flex h-9 shrink-0 items-center border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 text-[11px] text-[var(--text-secondary)] transition-[transform,border-color,color] duration-150 hover:border-[var(--accent-blue)] hover:text-[var(--text-primary)] active:scale-[0.97] lg:hidden"
          >
            {mobileDetailsOpen ? '收起雷达' : '展开雷达'}
          </button>
        </div>

        {/* Sub-row: Team / T+CT Role + IGL / Age */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-secondary)]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <TeamLogo
              teamId={team.id}
              shortName={team.shortName}
              teamName={team.name}
              size="xs"
            />
            <span className="truncate font-semibold text-[var(--text-primary)]">{team.name}</span>
          </span>
          {career.benched ? (
            <span className="border border-[var(--accent-red)] px-1 py-0.5 text-[11px] leading-none text-[#e07070]">
              替补
            </span>
          ) : null}
          <span aria-hidden="true">/</span>
          <span translate="no" className="font-num text-[12px] text-[var(--text-primary)]">
            {player.tRole}/{player.ctRole}
          </span>
          {player.isIGL ? (
            <span
              translate="no"
              className="font-num border border-[var(--accent-gold)] px-1 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
            >
              IGL
            </span>
          ) : null}
          <span aria-hidden="true">/</span>
          <span className="font-num text-[12px] text-[var(--text-primary)]">{player.age} 岁</span>
        </div>
      </div>

      {/* Core KV Data Table */}
      <dl className="divide-y divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] text-[12px]">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">当前日期</dt>
          <dd className="font-num font-medium text-[var(--text-primary)]">{metrics.dateLabel}</dd>
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">版本 / 时代</dt>
          <dd translate="no" className="font-num font-medium text-[var(--text-primary)]">
            {metrics.eraLabel}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">年度 Rating</dt>
          <dd className={`font-num font-semibold ${getRatingColorClass(metrics.yearRating)}`}>
            {metrics.yearRating !== null ? metrics.yearRating.toFixed(2) : '--'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">Major / S 冠</dt>
          <dd className="font-num font-semibold text-[var(--text-primary)]">
            <span className={metrics.majorTitles > 0 ? 'text-[var(--accent-gold)]' : ''}>
              {metrics.majorTitles}
            </span>
            <span className="mx-1 text-[var(--text-secondary)]">/</span>
            <span>{metrics.sTitles}</span>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">HLTV 最高排名</dt>
          <dd
            className={`font-num font-semibold ${
              metrics.bestHltvRank !== null && metrics.bestHltvRank <= 5
                ? 'text-[var(--accent-gold)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {metrics.bestHltvRank !== null ? `#${metrics.bestHltvRank}` : '--'}
          </dd>
        </div>
      </dl>

      {/* Collapsible Details on Mobile (Always visible on lg+) */}
      <div
        id="player-sidebar-details"
        className={mobileDetailsOpen ? 'block' : 'hidden lg:block'}
      >
        {/* Native SVG Six-Attribute Radar Chart */}
        <section className="border-b border-[var(--border-subtle)] px-3 py-2.5">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-[12px] font-semibold text-[var(--text-primary)]">
              六维能力雷达 (<span className="font-num">1.0-10.0</span>)
            </h2>
            <span className="font-num text-[11px] text-[var(--text-secondary)]">当前数值</span>
          </div>
          <RadarChart attributes={player.attributes} />
        </section>

        {/* Hidden Trait Badges & Opening Talents */}
        <section className="space-y-3 px-3.5 py-3">
          <div>
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              隐性评估词条
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {hiddenTraits.map((trait) => (
                <span
                  key={trait.key}
                  className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] leading-tight ${
                    trait.isRare
                      ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-primary)]'
                  }`}
                >
                  <span className="text-[var(--text-secondary)]">{trait.categoryLabel}</span>
                  <span className="font-medium">{trait.label}</span>
                </span>
              ))}
            </div>
          </div>

          {talents.length > 0 ? (
            <div>
              <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                生效开局天赋
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {talents.map((talent) => (
                  <span
                    key={talent.id}
                    title={talent.desc}
                    className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] leading-tight ${
                      talent.rarity === 'SSR'
                        ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span translate="no" className="font-num font-semibold">
                      {talent.rarity}
                    </span>
                    <span>{talent.name}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </aside>
  );
}
