import { forwardRef, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { HltvTop20PosterData } from '../types';
import { playLaunchConfirm, playMechanicalTick } from '../utils/sound';
import { computeStatBarPercent, exportTop20PosterNode } from './archiveHelpers';
import { CountryFlag } from './CountryFlag';
import { PlayerSilhouette } from './PlayerSilhouette';
import { ShareQrFooter } from './ShareQrFooter';
import { TeamLogo } from './TeamLogo';

export interface Top20PosterModalProps {
  poster: HltvTop20PosterData;
  onDismiss: () => void;
  muted?: boolean;
  defaultIncludeQr?: boolean;
}

export interface Top20PosterCanvasProps {
  poster: HltvTop20PosterData;
  includeQr: boolean;
  headingId?: string;
}

function SectionRuleHeading({ title, rightNote }: { title: string; rightNote?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <h3
        translate="no"
        className="font-num shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#e5c97b]"
      >
        {title}
      </h3>
      <span aria-hidden="true" className="h-px flex-1 bg-[rgba(201,162,75,0.3)]" />
      {rightNote ? (
        <span
          translate="no"
          className="font-num shrink-0 text-[11px] tracking-wide text-[#b4bcc6]"
        >
          {rightNote}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Pure black-gold editorial poster canvas (zero portrait photo) designed for both on-screen
 * display and clean 2x PNG export with zero external UI chrome pollution.
 */
export const Top20PosterCanvas = forwardRef<HTMLDivElement, Top20PosterCanvasProps>(
  function Top20PosterCanvas({ poster, includeQr, headingId = 'top20-poster-heading' }, ref) {
    const podiumColumns = [
      {
        rank: '1ST',
        items: poster.notableTeamAchievements.first,
        badgeClass: 'bg-[#c9a24b] text-[#0c0d0f] border border-[#c9a24b]',
        listClass: 'text-[#f0f4f8]',
      },
      {
        rank: '2ND',
        items: poster.notableTeamAchievements.second,
        badgeClass: 'border border-[#c5cfd9] bg-transparent text-[#e6ebf1]',
        listClass: 'text-[#d3dbe4]',
      },
      {
        rank: '3RD',
        items: poster.notableTeamAchievements.third,
        badgeClass: 'border border-[#a8864c] bg-transparent text-[#d9bc7e]',
        listClass: 'text-[#b8c2cd]',
      },
    ] as const;

    return (
      <div
        ref={ref}
        data-testid="top20-poster-canvas"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 68% 42% at 86% 10%, rgba(201,162,75,0.14), transparent 72%), linear-gradient(158deg, #0c0d0f 0%, #13110d 54%, #1a1610 100%)',
        }}
        className="relative w-full overflow-hidden border border-[#c9a24b] bg-[#0c0d0f] p-2.5 text-[#e6ebf1] sm:p-3.5"
      >
        {/* Inner architectural double-rule frame with corner registration ticks */}
        <div className="relative border border-[rgba(201,162,75,0.34)] px-4 py-4 sm:px-6 sm:py-5">
          {/* Corner registration L-marks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2 border-[#c9a24b]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r-2 border-t-2 border-[#c9a24b]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2 border-[#c9a24b]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-[#c9a24b]"
          />

          {/* Low-opacity team shortName architectural watermark */}
          <span
            aria-hidden="true"
            translate="no"
            className="font-num pointer-events-none absolute right-3 top-5 select-none text-[84px] font-bold uppercase leading-none tracking-[0.14em] text-[#e5c97b]/[0.06] sm:text-[112px]"
          >
            {poster.teamShortName}
          </span>

          {/* SECTION 1: Top Masthead + Editorial Silhouette Plate */}
          <header className="relative border-b border-[rgba(201,162,75,0.35)] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <p
                translate="no"
                className="font-num font-semibold uppercase tracking-[0.18em] text-[#c9a24b]"
              >
                HLTV TOP 20 PLAYERS OF {poster.year}
              </p>
              <p translate="no" className="font-num text-[#b4bcc6]">
                {poster.gameVersion === 'CS2' ? 'CS2' : 'CS:GO'} · SCORE{' '}
                {poster.annualScore.toFixed(1)}
              </p>
            </div>

            <div className="mt-2.5 flex items-end justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h2
                  id={headingId}
                  className="truncate text-[32px] font-bold leading-none tracking-[-0.02em] text-[#e5c97b] [text-wrap:balance] sm:text-[42px]"
                >
                  {poster.playerId}
                </h2>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#d5dce4]">
                  <CountryFlag code={poster.countryCode} size="sm" />
                  {poster.realName ? (
                    <span className="font-medium text-[#e6ebf1]">{poster.realName}</span>
                  ) : null}
                  <span className="font-num text-[#b4bcc6]">
                    <span translate="no">AGE</span> {poster.age}
                  </span>
                  <span aria-hidden="true" className="text-[rgba(201,162,75,0.6)]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide text-[#f0f4f8]">
                    <TeamLogo
                      teamId={poster.teamId}
                      shortName={poster.teamShortName}
                      teamName={poster.teamName}
                      size="sm"
                    />
                    <span>{poster.teamName}</span>
                  </span>
                </div>
              </div>

              <div
                data-testid="poster-player-silhouette"
                className="shrink-0 border border-[rgba(201,162,75,0.45)] bg-[#0c0d0f] p-1"
              >
                <PlayerSilhouette
                  variant="gold"
                  size={76}
                  className="h-[68px] w-[68px] sm:h-[80px] sm:w-[80px]"
                />
              </div>
            </div>
          </header>

          {/* SECTION 2: Honors Band (MVP AWARDS | EVP AWARDS) */}
          <section
            aria-label="年度 MVP 与 EVP 荣誉"
            className="mt-4 grid grid-cols-1 border border-[rgba(201,162,75,0.35)] bg-[#0c0d0f]/60 sm:grid-cols-2"
          >
            <div data-testid="poster-mvp-awards" className="min-w-0">
              <div className="flex items-center justify-between border-b border-[rgba(201,162,75,0.3)] bg-[rgba(201,162,75,0.12)] px-3 py-1.5">
                <h3
                  translate="no"
                  className="font-num text-[11px] font-semibold uppercase tracking-[0.16em] text-[#e5c97b]"
                >
                  MVP AWARDS
                </h3>
                <span className="font-num text-[11px] font-semibold text-[#e5c97b]">
                  {poster.mvpAwards.length}
                </span>
              </div>
              <p className="px-3 py-2 text-[12px] leading-relaxed text-[#e6ebf1]">
                {poster.mvpAwards.length > 0 ? poster.mvpAwards.join(' | ') : '--'}
              </p>
            </div>

            <div
              data-testid="poster-evp-awards"
              className="min-w-0 border-t border-[rgba(201,162,75,0.3)] sm:border-l sm:border-t-0"
            >
              <div className="flex items-center justify-between border-b border-[rgba(201,162,75,0.3)] bg-[rgba(201,162,75,0.08)] px-3 py-1.5">
                <h3
                  translate="no"
                  className="font-num text-[11px] font-semibold uppercase tracking-[0.16em] text-[#e5c97b]"
                >
                  EVP AWARDS
                </h3>
                <span className="font-num text-[11px] font-semibold text-[#d5dce4]">
                  {poster.evpAwards.length}
                </span>
              </div>
              <p className="px-3 py-2 text-[12px] leading-relaxed text-[#d5dce4]">
                {poster.evpAwards.length > 0 ? poster.evpAwards.join(' | ') : '--'}
              </p>
            </div>
          </section>

          {/* SECTION 3: Notable Team Achievements (1ST / 2ND / 3RD Podium) */}
          <section
            aria-label="年度战队成绩"
            data-testid="poster-team-achievements"
            className="mt-4 space-y-2.5"
          >
            <SectionRuleHeading title="NOTABLE TEAM ACHIEVEMENTS" />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {podiumColumns.map((col) => (
                <div
                  key={col.rank}
                  data-podium-rank={col.rank}
                  className="min-w-0 border border-[rgba(201,162,75,0.24)] bg-[#0c0d0f]/55 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[rgba(201,162,75,0.18)] pb-1.5">
                    <span
                      translate="no"
                      className={`font-num inline-block px-1.5 py-0.5 text-[11px] font-bold leading-none ${col.badgeClass}`}
                    >
                      {col.rank}
                    </span>
                    <span className="font-num text-[11px] text-[#b4bcc6]">{col.items.length}</span>
                  </div>
                  {col.items.length > 0 ? (
                    <ul className={`mt-1.5 space-y-1 text-[11px] leading-snug ${col.listClass}`}>
                      {col.items.map((eventName, idx) => (
                        <li key={`${col.rank}_${idx}_${eventName}`} className="truncate">
                          {eventName}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="font-num mt-1.5 text-[11px] text-[#b4bcc6]">--</p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 4: Personal Stats (7 Horizontal Bars + Continuous White AVERAGE Line) */}
          <section
            aria-label="个人核心数据柱状对比"
            data-testid="poster-personal-stats"
            className="mt-4 space-y-2"
          >
            <SectionRuleHeading title="PERSONAL STATS" rightNote="BENCHMARK" />

            {/* Benchmark scale header aligned strictly over bar track center */}
            <div className="grid grid-cols-[96px_minmax(0,1fr)_60px] items-center gap-2.5 sm:grid-cols-[112px_minmax(0,1fr)_66px]">
              <span aria-hidden="true" />
              <div className="relative h-4">
                <span
                  translate="no"
                  data-testid="poster-average-label"
                  className="font-num absolute left-1/2 top-0 -translate-x-1/2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white"
                >
                  AVERAGE
                </span>
              </div>
              <span aria-hidden="true" />
            </div>

            <div className="relative flex flex-col gap-1.5">
              {/* Continuous white vertical AVERAGE benchmark guide across all 7 bars */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid grid-cols-[96px_minmax(0,1fr)_60px] gap-2.5 sm:grid-cols-[112px_minmax(0,1fr)_66px]"
              >
                <span />
                <div className="relative">
                  <span
                    data-testid="poster-average-line"
                    className="absolute bottom-0 left-1/2 top-0 z-10 w-px -translate-x-1/2 bg-white/85"
                  />
                </div>
                <span />
              </div>

              {poster.personalStats.map((stat) => {
                const isGold = Boolean(stat.highlight) || stat.key === 'rating';
                const pct = computeStatBarPercent(stat);

                return (
                  <div
                    key={stat.key}
                    data-personal-stat={stat.key}
                    className="grid grid-cols-[96px_minmax(0,1fr)_60px] items-center gap-2.5 sm:grid-cols-[112px_minmax(0,1fr)_66px]"
                  >
                    <span
                      translate="no"
                      className={`font-num truncate text-[11px] tracking-wider ${
                        isGold ? 'font-bold text-[#e5c97b]' : 'font-medium text-[#c0cad5]'
                      }`}
                    >
                      {stat.label}
                    </span>

                    <div className="relative h-3.5 w-full overflow-hidden border border-[rgba(201,162,75,0.2)] bg-[#161a20]">
                      <div
                        data-stat-bar-fill={stat.key}
                        style={{
                          width: `${pct}%`,
                          backgroundImage: isGold
                            ? 'linear-gradient(90deg, #9d7c34 0%, #e5c97b 100%)'
                            : 'linear-gradient(90deg, #3c4857 0%, #9fb0c2 100%)',
                        }}
                        className="h-full"
                      />
                    </div>

                    <span
                      data-stat-value={stat.key}
                      className={`font-num text-right text-[12px] ${
                        isGold ? 'font-bold text-[#e5c97b]' : 'font-semibold text-[#f0f4f8]'
                      }`}
                    >
                      {stat.formattedValue}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 5: Notable Stats (2-Column Grid) + Monumental Metallic Gold #RANK */}
          <section
            aria-label="年度亮点数据与最终排名"
            className="mt-4 grid grid-cols-1 gap-4 border-t border-[rgba(201,162,75,0.34)] pt-3.5 sm:grid-cols-[minmax(0,1fr)_168px] sm:items-end"
          >
            <div data-testid="poster-notable-stats" className="min-w-0">
              <h3
                translate="no"
                className="font-num mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#e5c97b]"
              >
                NOTABLE STATS
              </h3>
              {poster.notableStats.length > 0 ? (
                <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {poster.notableStats.map((item, idx) => (
                    <li
                      key={`${idx}_${item.label}`}
                      data-notable-stat-item
                      className="flex items-baseline justify-between gap-2 border-b border-[rgba(201,162,75,0.16)] pb-1 text-[11px]"
                    >
                      <span className="min-w-0 truncate text-[#d5dce4]">{item.label}</span>
                      <span
                        translate="no"
                        className="font-num shrink-0 font-semibold text-[#e5c97b]"
                      >
                        {item.rankLabel}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-num text-[11px] text-[#b4bcc6]">--</p>
              )}
            </div>

            <div className="flex flex-col items-end justify-end border-t border-[rgba(201,162,75,0.24)] pt-3 text-right sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <span
                data-testid="poster-rank-display"
                translate="no"
                className="font-num text-[56px] font-bold leading-[0.88] tracking-tighter text-[#e5c97b] sm:text-[64px]"
              >
                #{poster.rank}
              </span>
              <span
                aria-hidden="true"
                className="my-2 block h-px w-full bg-[rgba(201,162,75,0.5)]"
              />
              <p
                data-testid="poster-year-colophon"
                translate="no"
                className="font-num text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f0f4f8]"
              >
                HLTV TOP 20 / {poster.year}
              </p>
              <p translate="no" className="font-num mt-0.5 text-[11px] text-[#b4bcc6]">
                {poster.teamShortName} · #{poster.rank}
              </p>
            </div>
          </section>

          {/* SECTION 6: Optional Archival QR Footer (strictly inside export canvas) */}
          {includeQr ? (
            <ShareQrFooter
              variant="gold"
              subtitle={`HLTV TOP 20 ${poster.year} 官方黑金典藏海报`}
              testId="poster-qr-svg"
            />
          ) : null}
        </div>
      </div>
    );
  },
);

export function Top20PosterModal({
  poster,
  onDismiss,
  muted = false,
  defaultIncludeQr = true,
}: Top20PosterModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const posterRef = useRef<HTMLDivElement>(null);
  const continueBtnRef = useRef<HTMLButtonElement>(null);
  const onDismissRef = useRef(onDismiss);

  const [includeQr, setIncludeQr] = useState<boolean>(defaultIncludeQr);
  const [exportStatus, setExportStatus] = useState<'idle' | 'exporting' | 'done' | 'error'>('idle');

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    continueBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismissRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  const handleToggleQr = () => {
    setIncludeQr((prev) => !prev);
    playMechanicalTick(muted);
  };

  const handleExportPng = async () => {
    if (!posterRef.current || exportStatus === 'exporting') return;
    setExportStatus('exporting');
    try {
      await exportTop20PosterNode(posterRef.current, poster);
      setExportStatus('done');
      playLaunchConfirm(muted);
    } catch {
      setExportStatus('error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/85 p-3 sm:p-5"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="top20-poster-heading"
        data-testid="top20-poster-modal"
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        style={{ transformOrigin: 'center' }}
        className="my-auto w-full max-w-[680px]"
      >
        {/* Exportable Black-Gold Poster Canvas */}
        <Top20PosterCanvas
          ref={posterRef}
          poster={poster}
          includeQr={includeQr}
          headingId="top20-poster-heading"
        />

        {/* External Control Bar (strictly excluded from PNG export) */}
        <div
          data-testid="top20-export-controls"
          className="mt-2.5 flex flex-col gap-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[36px] items-center gap-2 text-[12px] text-[var(--text-primary)]">
              <input
                type="checkbox"
                name="posterIncludeQr"
                data-testid="top20-qr-toggle"
                checked={includeQr}
                onChange={handleToggleQr}
                className="h-4 w-4 accent-[var(--accent-gold)]"
              />
              <span>附带网站二维码</span>
            </label>

            <span aria-live="polite" className="text-[11px] text-[var(--text-secondary)]">
              {exportStatus === 'exporting'
                ? '正在渲染高清 PNG…'
                : exportStatus === 'done'
                  ? '高清海报已开始下载'
                  : exportStatus === 'error'
                    ? '导出失败，请重试或检查浏览器下载权限'
                    : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="top20-export-btn"
              disabled={exportStatus === 'exporting'}
              onClick={handleExportPng}
              className="h-10 border border-[var(--accent-gold)] bg-[var(--bg-elevated)] px-3.5 text-[12px] font-semibold text-[#e5c97b] transition-[transform,background-color,border-color] duration-150 hover:bg-[rgba(201,162,75,0.16)] active:scale-[0.97] disabled:opacity-50 sm:h-9"
            >
              {exportStatus === 'exporting' ? '导出中…' : '导出高清 PNG'}
            </button>

            <button
              ref={continueBtnRef}
              type="button"
              data-testid="top20-continue-btn"
              onClick={onDismiss}
              className="h-10 border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-4 text-[12px] font-semibold text-[#12161b] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97] sm:h-9"
            >
              继续下一赛季
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
