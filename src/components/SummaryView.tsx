import { useRef, useState, useSyncExternalStore } from 'react';
import { ACHIEVEMENTS, TALENTS } from '../data';
import { type CareerStore, useCareerStore } from '../store';
import type { CareerSealTier, CareerSummaryData } from '../types';
import { playLaunchConfirm, playMechanicalTick } from '../utils/sound';
import {
  exportSummaryCardNode,
  getArchiveTeamMetaSafe,
  resolveCareerEndingMeta,
} from './archiveHelpers';
import { RadarChart } from './RadarChart';
import { ShareQrFooter } from './ShareQrFooter';
import type { WorldlineStatsState } from './useWorldlineStats';

export interface SummaryViewProps {
  store?: CareerStore;
  worldlineStats?: WorldlineStatsState;
  defaultIncludeQr?: boolean;
}

const ACHIEVEMENT_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
const TALENT_BY_ID = new Map(TALENTS.map((t) => [t.id, t]));
const NUMBER_FMT = new Intl.NumberFormat('zh-CN');
const DEFAULT_OFFLINE_STATS: WorldlineStatsState = { status: 'offline', data: null };

function getSealFrameClass(seal: CareerSealTier): {
  outer: string;
  inner: string;
  text: string;
} {
  if (seal === 'GOAT' || seal === 'HALL OF FAME' || seal === 'TOP TIER LEGEND') {
    return {
      outer: 'border-[var(--accent-gold)] bg-[#14120d]',
      inner: 'border-[rgba(201,162,75,0.45)]',
      text: 'text-[#e5c97b]',
    };
  }
  if (seal === 'STAR PRO') {
    return {
      outer: 'border-[var(--accent-blue)] bg-[#131a22]',
      inner: 'border-[var(--accent-blue)]/45',
      text: 'text-[#6ca6d9]',
    };
  }
  return {
    outer: 'border-[var(--border-strong)] bg-[var(--bg-base)]',
    inner: 'border-[var(--border-subtle)]',
    text: 'text-[var(--text-primary)]',
  };
}

function formatWorldlineRate(
  achId: string,
  worldlineStats: WorldlineStatsState,
): { label: string; isOnline: boolean } {
  if (
    worldlineStats.status === 'online' &&
    worldlineStats.data &&
    worldlineStats.data.totalCareers > 0
  ) {
    const count = worldlineStats.data.achievements[achId] ?? 0;
    const pct = ((count / worldlineStats.data.totalCareers) * 100).toFixed(1);
    return {
      label: `全球达成率 ${pct}% (${NUMBER_FMT.format(count)})`,
      isOnline: true,
    };
  }
  return { label: '本地已解锁 · 统计离线', isOnline: false };
}

function renderHltvBadgeList(summary: CareerSummaryData) {
  return summary.hltvResults.filter(
    (entry): entry is typeof entry & { rank: number } => entry.rank !== null,
  );
}

export function SummaryView({
  store = useCareerStore,
  worldlineStats = DEFAULT_OFFLINE_STATS,
  defaultIncludeQr = true,
}: SummaryViewProps) {
  const { career, summary, muted, resetCareer } = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );

  const summaryRef = useRef<HTMLDivElement>(null);
  const [includeQr, setIncludeQr] = useState<boolean>(defaultIncludeQr);
  const [exportStatus, setExportStatus] = useState<'idle' | 'exporting' | 'done' | 'error'>('idle');

  if (!career || !summary) {
    return null;
  }

  const ending = resolveCareerEndingMeta(career);
  const sealTheme = getSealFrameClass(summary.seal);
  const rankedHltvYears = renderHltvBadgeList(summary);
  const playerTalents = career.player.talentIds
    .map((id) => TALENT_BY_ID.get(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const worldlineItems = summary.unlockedWorldlineIds
    .map((id) => ACHIEVEMENT_BY_ID.get(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));
  const localItems = summary.unlockedLocalIds
    .map((id) => ACHIEVEMENT_BY_ID.get(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const handleToggleQr = () => {
    setIncludeQr((prev) => !prev);
    playMechanicalTick(muted);
  };

  const handleExportPng = async () => {
    if (!summaryRef.current || exportStatus === 'exporting') return;
    setExportStatus('exporting');
    try {
      await exportSummaryCardNode(summaryRef.current, career);
      setExportStatus('done');
      playLaunchConfirm(muted);
    } catch {
      setExportStatus('error');
    }
  };

  const handleRestart = () => {
    playMechanicalTick(muted);
    resetCareer();
  };

  const topRuleClass =
    ending.accent === 'gold'
      ? 'bg-[var(--accent-gold)]'
      : ending.accent === 'red'
        ? 'bg-[var(--accent-red)]'
        : 'bg-[var(--accent-blue)]';

  const endingBadgeClass =
    ending.accent === 'gold'
      ? 'border-[var(--accent-gold)] bg-[rgba(201,162,75,0.14)] text-[#e5c97b]'
      : ending.accent === 'red'
        ? 'border-[var(--accent-red)] bg-[rgba(196,83,83,0.14)] text-[#e07070]'
        : 'border-[var(--accent-blue)] bg-[rgba(59,125,181,0.14)] text-[#6ca6d9]';

  const endingBorderClass =
    ending.accent === 'gold'
      ? 'border-l-[var(--accent-gold)]'
      : ending.accent === 'red'
        ? 'border-l-[var(--accent-red)]'
        : 'border-l-[var(--accent-blue)]';

  return (
    <main id="main-content" className="mx-auto max-w-[960px] px-3 py-4 sm:px-4 sm:py-6">
      {/* Exportable Long-Card Editorial Career Archive */}
      <article
        ref={summaryRef}
        data-testid="summary-export-canvas"
        data-ending-type={ending.isTimelineCap ? 'timeline_cap_2027' : (career.retirementReason ?? 'retired')}
        className="border border-[var(--border-strong)] bg-[var(--bg-panel)]"
      >
        <div aria-hidden="true" className={`h-1 w-full ${topRuleClass}`} />

        <div className="space-y-5 p-4 sm:p-6">
          {/* BLOCK 1: Header Dossier & Geometric Career Seal Stamp */}
          <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  translate="no"
                  className={`font-num border px-2 py-0.5 text-[11px] font-semibold leading-none ${endingBadgeClass}`}
                >
                  {ending.badge}
                </span>
                <span className="font-num text-[11px] text-[var(--text-secondary)]">
                  {career.player.debutYear}-{career.currentDate.year} · 最终年龄 {career.player.age} 岁
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="truncate text-[28px] font-bold leading-none tracking-tight text-[var(--text-primary)] [text-wrap:balance] sm:text-[34px]">
                  {career.player.id}
                </h1>
                <span
                  translate="no"
                  className="font-num shrink-0 border border-[var(--border-strong)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--text-primary)]"
                >
                  [{career.player.countryCode}]
                </span>
                {career.player.realName ? (
                  <span className="text-[13px] text-[var(--text-secondary)]">
                    {career.player.realName}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                <span
                  translate="no"
                  className="font-num border border-[var(--border-subtle)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                >
                  T: {career.player.tRole}
                </span>
                <span
                  translate="no"
                  className="font-num border border-[var(--border-subtle)] bg-[var(--bg-base)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                >
                  CT: {career.player.ctRole}
                </span>
                {career.player.isIGL ? (
                  <span
                    translate="no"
                    className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]"
                  >
                    IGL
                  </span>
                ) : null}
              </div>

              <div
                data-testid="summary-ending-banner"
                className={`border-l-2 bg-[var(--bg-base)] px-3 py-2 ${endingBorderClass}`}
              >
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {ending.title}
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  {ending.subtitle}
                </p>
              </div>
            </div>

            {/* Geometric Archival Seal Stamp */}
            <div
              data-testid="summary-career-seal"
              className={`shrink-0 border p-1.5 sm:min-w-[190px] ${sealTheme.outer}`}
            >
              <div className={`border px-4 py-3 text-center ${sealTheme.inner}`}>
                <p
                  translate="no"
                  className="font-num text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]"
                >
                  CAREER SEAL
                </p>
                <p
                  translate="no"
                  className={`font-num mt-1.5 text-[20px] font-bold leading-tight tracking-wide ${sealTheme.text}`}
                >
                  {summary.seal}
                </p>
                <p className="font-num mt-2 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--text-secondary)]">
                  荣誉分{' '}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {summary.honorScore.toFixed(1)}
                  </span>
                </p>
              </div>
            </div>
          </header>

          {/* BLOCK 2: Club Tenure Timeline */}
          <section aria-label="效力战队时间线" data-testid="summary-team-timeline">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                效力战队时间线
              </h2>
              <span className="font-num text-[11px] text-[var(--text-secondary)]">
                共 {career.teamHistory.length} 段效力履历
              </span>
            </div>

            <ol className="flex flex-wrap items-center gap-2">
              {career.teamHistory.map((stint, idx) => {
                const team = getArchiveTeamMetaSafe(stint.teamId);
                const spanLabel =
                  stint.fromYear === stint.toYear
                    ? `${stint.fromYear}`
                    : `${stint.fromYear}-${stint.toYear}`;
                const isLast = idx === career.teamHistory.length - 1;

                return (
                  <li
                    key={`${stint.teamId}_${stint.fromYear}_${idx}`}
                    className="flex items-center gap-2"
                  >
                    <div className="flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 py-1.5">
                      <span
                        translate="no"
                        className="font-num border border-[var(--border-strong)] bg-[var(--bg-panel)] px-1 py-0.5 text-[11px] leading-none text-[var(--text-secondary)]"
                      >
                        {team.countryCode}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                          {team.name}
                        </p>
                        <p className="font-num text-[11px] text-[var(--text-secondary)]">
                          {spanLabel}
                        </p>
                      </div>
                    </div>

                    {!isLast ? (
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                        className="shrink-0 text-[var(--text-secondary)]"
                      >
                        <path d="M4 2.5 8 6 4 9.5" />
                      </svg>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>

          {/* BLOCK 3: Career Aggregate Metrics + Epitaph + Peak Six-Axis Radar Chart */}
          <section
            aria-label="生涯总数据与巅峰六维雷达图"
            className="grid grid-cols-1 gap-4 border-t border-[var(--border-subtle)] pt-5 lg:grid-cols-[minmax(0,1fr)_310px]"
          >
            <div className="min-w-0 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                  生涯核心统计与墓志铭
                </h2>
                <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                  CAREER METRICS
                </span>
              </div>

              <dl
                data-testid="summary-career-metrics"
                className="grid grid-cols-2 gap-px border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-3"
              >
                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">生涯平均 Rating</dt>
                  <dd
                    className={`font-num mt-1 text-[20px] font-semibold ${
                      summary.careerAvgRating >= 1.05
                        ? 'text-[var(--accent-green)]'
                        : summary.careerAvgRating < 0.9
                          ? 'text-[#e07070]'
                          : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {summary.careerAvgRating.toFixed(2)}
                  </dd>
                </div>

                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">总正赛场次</dt>
                  <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--text-primary)]">
                    {summary.totalTournaments}
                  </dd>
                </div>

                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">Major 冠军</dt>
                  <dd className="font-num mt-1 text-[20px] font-semibold text-[#e5c97b]">
                    {summary.majorTitles}
                  </dd>
                </div>

                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">S 级总冠 (含 Major)</dt>
                  <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--text-primary)]">
                    {summary.t1Titles}
                  </dd>
                </div>

                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">赛事 MVP / EVP</dt>
                  <dd className="font-num mt-1 text-[20px] font-semibold text-[var(--text-primary)]">
                    {summary.mvpCount} / {summary.evpCount}
                  </dd>
                </div>

                <div className="bg-[var(--bg-base)] px-3 py-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">HLTV TOP 20 次数 / 最高</dt>
                  <dd className="font-num mt-1 text-[20px] font-semibold text-[#e5c97b]">
                    {summary.hltvTop20Appearances}
                    <span className="ml-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
                      {summary.bestHltvRank !== null ? `(#${summary.bestHltvRank})` : '(--)'}
                    </span>
                  </dd>
                </div>
              </dl>

              {/* Ranked HLTV TOP 20 year tags */}
              {rankedHltvYears.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    translate="no"
                    className="font-num mr-1 text-[11px] font-semibold text-[var(--text-secondary)]"
                  >
                    HLTV TOP 20:
                  </span>
                  {rankedHltvYears.map((item) => (
                    <span
                      key={item.year}
                      translate="no"
                      className="font-num border border-[var(--accent-gold)]/70 bg-[#14120d] px-2 py-0.5 text-[11px] font-semibold text-[#e5c97b]"
                    >
                      {item.year} #{item.rank}
                    </span>
                  ))}
                </div>
              ) : null}

              {/* Career Epitaph Quote */}
              <div
                data-testid="summary-epitaph"
                className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    生涯墓志铭
                  </h3>
                  <span className="font-num text-[11px] text-[#6ca6d9]">
                    {summary.epitaph.prefix}
                  </span>
                </div>
                <blockquote className="mt-2 border-l-2 border-[var(--border-strong)] pl-3 text-[13px] leading-relaxed text-[var(--text-primary)]">
                  {summary.epitaph.text}
                </blockquote>
              </div>
            </div>

            {/* Peak Six-Axis Native SVG Radar Chart */}
            <div
              data-testid="summary-peak-radar"
              className="flex flex-col justify-between border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                  <h3 className="text-[12px] font-semibold text-[var(--text-primary)]">
                    巅峰六维雷达图
                  </h3>
                  <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                    PEAK 1.0-10.0
                  </span>
                </div>
                <div className="mt-2">
                  <RadarChart
                    attributes={career.player.peakAttributes}
                    ariaLabel={`${career.player.id} 巅峰六维能力雷达图`}
                  />
                </div>
              </div>

              {playerTalents.length > 0 ? (
                <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                  <p className="text-[11px] text-[var(--text-secondary)]">携带天赋词条</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {playerTalents.map((talent) => (
                      <span
                        key={talent.id}
                        className={`border px-1.5 py-0.5 text-[11px] ${
                          talent.rarity === 'SSR'
                            ? 'border-[var(--accent-gold)] text-[#e5c97b]'
                            : 'border-[var(--border-strong)] text-[var(--text-primary)]'
                        }`}
                      >
                        {talent.name}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* BLOCK 4: Achievements Unlocked (Worldline + Local) */}
          <section
            aria-label="本局解锁成就与全服世界线"
            data-testid="summary-achievements"
            className="space-y-3 border-t border-[var(--border-subtle)] pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                本局解锁成就与全服世界线
              </h2>
              <span className="font-num text-[11px] text-[var(--text-secondary)]">
                世界线 {worldlineItems.length} 项 · 本地 {localItems.length} 项
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* Worldline Achievements */}
              <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <h3 className="text-[12px] font-semibold text-[#e5c97b]">全服世界线成就</h3>
                  <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                    WORLDLINE
                  </span>
                </div>

                {worldlineItems.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {worldlineItems.map((ach) => {
                      const rate = formatWorldlineRate(ach.id, worldlineStats);
                      return (
                        <li
                          key={ach.id}
                          data-summary-achievement={ach.id}
                          className="border border-[var(--accent-gold)]/70 bg-[var(--bg-elevated)] px-2.5 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="min-w-0 truncate text-[12px] font-semibold text-[var(--text-primary)]">
                              {ach.name}
                            </span>
                            <span
                              className={`font-num text-[11px] ${
                                rate.isOnline ? 'text-[#e5c97b]' : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {rate.label}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {ach.desc}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-[12px] text-[var(--text-secondary)]">
                    本局未触发特殊全服世界线分歧成就。
                  </p>
                )}
              </div>

              {/* Local Achievements */}
              <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] p-3">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <h3 className="text-[12px] font-semibold text-[var(--text-primary)]">
                    本地生涯成就
                  </h3>
                  <span translate="no" className="font-num text-[11px] text-[var(--text-secondary)]">
                    LOCAL
                  </span>
                </div>

                {localItems.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {localItems.map((ach) => (
                      <li
                        key={ach.id}
                        data-summary-achievement={ach.id}
                        className="border border-[var(--accent-green)]/70 bg-[var(--bg-elevated)] px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-[12px] font-semibold text-[var(--text-primary)]">
                            {ach.name}
                          </span>
                          <span className="font-num shrink-0 border border-[var(--accent-green)] px-1 py-0.5 text-[11px] leading-none text-[var(--accent-green)]">
                            已解锁
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {ach.desc}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-[12px] text-[var(--text-secondary)]">
                    本局暂无额外本地生涯成就解锁。
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* BLOCK 5: Optional Archival QR Footer (strictly inside export canvas) */}
          {includeQr ? (
            <ShareQrFooter
              variant="slate"
              subtitle={`${career.player.id} 职业生涯结算档案长图`}
              testId="summary-qr-svg"
            />
          ) : null}
        </div>
      </article>

      {/* External Bottom Action Bar (strictly excluded from PNG export) */}
      <div
        data-testid="summary-export-controls"
        className="mt-3 flex flex-col gap-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-[36px] items-center gap-2 text-[12px] text-[var(--text-primary)]">
            <input
              type="checkbox"
              name="summaryIncludeQr"
              data-testid="summary-qr-toggle"
              checked={includeQr}
              onChange={handleToggleQr}
              className="h-4 w-4 accent-[var(--accent-blue)]"
            />
            <span>附带网站二维码</span>
          </label>

          <span aria-live="polite" className="text-[11px] text-[var(--text-secondary)]">
            {exportStatus === 'exporting'
              ? '正在渲染战绩长图 PNG…'
              : exportStatus === 'done'
                ? '战绩长图已开始下载'
                : exportStatus === 'error'
                  ? '导出失败，请重试或检查浏览器下载权限'
                  : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="summary-export-btn"
            disabled={exportStatus === 'exporting'}
            onClick={handleExportPng}
            className="h-10 border border-[var(--accent-gold)] bg-[var(--bg-elevated)] px-4 text-[12px] font-semibold text-[#e5c97b] transition-[transform,background-color,border-color] duration-150 hover:bg-[rgba(201,162,75,0.16)] active:scale-[0.97] disabled:opacity-50 sm:h-9"
          >
            {exportStatus === 'exporting' ? '导出中…' : '导出战绩长图 (PNG)'}
          </button>

          <button
            type="button"
            data-testid="summary-restart-btn"
            onClick={handleRestart}
            className="h-10 border border-[var(--accent-blue)] bg-[#2e689b] px-4 text-[12px] font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-[var(--accent-blue)] active:scale-[0.97] sm:h-9"
          >
            重开新的一局
          </button>
        </div>
      </div>
    </main>
  );
}
