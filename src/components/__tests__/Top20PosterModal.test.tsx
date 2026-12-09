import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMOJI_PATTERN } from '../../engine';
import type { HltvTop20PosterData } from '../../types';
import { buildQrSvgGeometry, sanitizeExportFilename } from '../../utils/exportImage';
import { computeStatBarPercent, exportTop20PosterNode } from '../archiveHelpers';
import { Top20PosterModal } from '../Top20PosterModal';

const { toPngMock } = vi.hoisted(() => ({
  toPngMock: vi.fn<() => Promise<string>>(),
}));

vi.mock('html-to-image', () => ({
  toPng: toPngMock,
}));

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SAMPLE_POSTER: HltvTop20PosterData = {
  year: 2026,
  rank: 3,
  annualScore: 109.6,
  gameVersion: 'CS2',
  playerId: 'donkClone',
  realName: 'Danil Test',
  countryCode: 'RU',
  age: 19,
  teamId: 'spirit',
  teamName: 'Team Spirit',
  teamShortName: 'TS',
  mvpAwards: ['IEM 科隆 2026', 'StarLadder 布达佩斯 Major'],
  evpAwards: ['IEM 卡托维兹 2026', 'ESL Pro League S23'],
  notableTeamAchievements: {
    first: ['IEM 科隆 2026', 'StarLadder 布达佩斯 Major'],
    second: ['IEM 卡托维兹 2026'],
    third: ['ESL Pro League S23', 'BLAST Premier Spring Final'],
  },
  personalStats: [
    { key: 'kpr', label: 'KPR', value: 0.88, average: 0.68, formattedValue: '0.88', min: 0.45, max: 0.95 },
    { key: 'surviving', label: 'SURVIVING', value: 35.4, average: 33.0, formattedValue: '35.4%', min: 20, max: 50 },
    { key: 'adr', label: 'ADR', value: 91.6, average: 73.5, formattedValue: '91.6', min: 55, max: 98 },
    { key: 'multiKills', label: 'MULTI-KILLS', value: 23.8, average: 16.5, formattedValue: '23.8%', min: 8, max: 28 },
    { key: 'kast', label: 'KAST', value: 76.2, average: 70.5, formattedValue: '76.2%', min: 58, max: 82 },
    { key: 'roundSwing', label: 'ROUND SWING', value: 2.94, average: 0.0, formattedValue: '+2.94%', min: -3.0, max: 4.0 },
    { key: 'rating', label: 'RATING', value: 1.32, average: 1.0, formattedValue: '1.32', min: 0.8, max: 1.4, highlight: true },
  ],
  notableStats: [
    { label: '1.39 rating on Mirage', rankLabel: '#2' },
    { label: '1.35 rating on Nuke', rankLabel: '#3' },
    { label: '1.34 rating at Majors', rankLabel: '#1' },
    { label: '1.32 Big Events rating', rankLabel: '#3' },
    { label: '91.6 ADR in Big Events', rankLabel: '#2' },
    { label: '0.88 kills per round', rankLabel: '#1' },
    { label: '76.2% KAST consistency', rankLabel: '#5' },
    { label: '+2.94% Round Swing', rankLabel: '#2' },
  ],
};

afterEach(() => {
  toPngMock.mockReset();
  vi.unstubAllGlobals();
});

describe('Top20PosterModal: black-gold editorial poster completeness', () => {
  it('renders player ID, SVG CountryFlag, gold PlayerSilhouette, TeamLogo, MVP/EVP awards, 1ST/2ND/3RD podiums, all 7 personal stats with AVERAGE line, notable stats, and #RANK with zero img tags', () => {
    const html = renderToStaticMarkup(
      <Top20PosterModal poster={SAMPLE_POSTER} onDismiss={() => {}} />,
    );

    // No <img> tag in the black-gold vector poster (keeps PNG export synchronous & photo-free)
    expect(html).not.toContain('<img');

    // Header masthead, vector flag, team logo, editorial silhouette & watermark
    expect(html).toContain('HLTV TOP 20 PLAYERS OF 2026');
    expect(html).toContain('donkClone');
    expect(html).toContain('data-country-flag="RU"');
    expect(html).not.toContain('[RU]');
    expect(html).toContain('data-team-logo="spirit"');
    expect(html).toContain('data-testid="poster-player-silhouette"');
    expect(html).toContain('data-silhouette-variant="gold"');
    expect(html).toContain('Danil Test');
    expect(html).toContain('Team Spirit');
    expect(html).toContain('TS');

    // MVP & EVP honor bands with pipe delimiter
    expect(html).toContain('MVP AWARDS');
    expect(html).toContain('EVP AWARDS');
    expect(html).toContain('IEM 科隆 2026 | StarLadder 布达佩斯 Major');
    expect(html).toContain('IEM 卡托维兹 2026 | ESL Pro League S23');

    // Team podium 1ST / 2ND / 3RD
    expect(html).toContain('NOTABLE TEAM ACHIEVEMENTS');
    expect(html).toContain('data-podium-rank="1ST"');
    expect(html).toContain('data-podium-rank="2ND"');
    expect(html).toContain('data-podium-rank="3RD"');
    expect(html).toContain('BLAST Premier Spring Final');

    // All 7 PERSONAL STATS rows + AVERAGE vertical benchmark
    expect(html).toContain('PERSONAL STATS');
    expect(html).toContain('data-testid="poster-average-label"');
    expect(html).toContain('AVERAGE');
    expect(html).toContain('data-testid="poster-average-line"');

    const expectedKeys = ['kpr', 'surviving', 'adr', 'multiKills', 'kast', 'roundSwing', 'rating'];
    for (const key of expectedKeys) {
      expect(html).toContain(`data-personal-stat="${key}"`);
      expect(html).toContain(`data-stat-bar-fill="${key}"`);
    }
    for (const stat of SAMPLE_POSTER.personalStats) {
      expect(html).toContain(stat.label);
      expect(html).toContain(stat.formattedValue);
    }

    // Notable stats & monumental #RANK colophon
    expect(html).toContain('NOTABLE STATS');
    for (const item of SAMPLE_POSTER.notableStats) {
      expect(html).toContain(item.label);
      expect(html).toContain(item.rankLabel);
    }
    expect(html).toContain('data-testid="poster-rank-display"');
    expect(html).toContain('#3');
    expect(html).toContain('HLTV TOP 20 / 2026');

    // Stat bar piecewise benchmark math: average == 50%, below < 50%, above > 50%
    expect(
      computeStatBarPercent({
        key: 'rating',
        label: 'RATING',
        value: 1.0,
        average: 1.0,
        formattedValue: '1.00',
        min: 0.8,
        max: 1.4,
      }),
    ).toBe(50);
    expect(
      computeStatBarPercent({
        key: 'rating',
        label: 'RATING',
        value: 0.9,
        average: 1.0,
        formattedValue: '0.90',
        min: 0.8,
        max: 1.4,
      }),
    ).toBeLessThan(50);
    expect(computeStatBarPercent(SAMPLE_POSTER.personalStats[6]!)).toBeGreaterThan(80);
  });
});

describe('Top20PosterModal: QR toggle, PNG export boundary & html-to-image download', () => {
  it('checks QR toggle by default, renders inline SVG QR inside poster canvas, removes QR when unchecked, and keeps export controls outside canvas', () => {
    const withQrHtml = renderToStaticMarkup(
      <Top20PosterModal poster={SAMPLE_POSTER} onDismiss={() => {}} />,
    );

    // Checkbox checked by default
    expect(withQrHtml).toMatch(/data-testid="top20-qr-toggle"[^>]*checked=""/);
    expect(withQrHtml).toContain('附带网站二维码');
    expect(withQrHtml).toContain('data-testid="poster-qr-svg"');
    expect(withQrHtml).toContain('<path d="M');

    // Verify QR SVG sits strictly INSIDE poster canvas while export controls sit strictly OUTSIDE
    const canvasStart = withQrHtml.indexOf('data-testid="top20-poster-canvas"');
    const qrIndex = withQrHtml.indexOf('data-testid="poster-qr-svg"');
    const controlsStart = withQrHtml.indexOf('data-testid="top20-export-controls"');
    const exportBtnIndex = withQrHtml.indexOf('data-testid="top20-export-btn"');
    expect(canvasStart).toBeGreaterThan(-1);
    expect(qrIndex).toBeGreaterThan(canvasStart);
    expect(controlsStart).toBeGreaterThan(qrIndex);
    expect(exportBtnIndex).toBeGreaterThan(controlsStart);

    // Unchecked state removes QR SVG cleanly from poster canvas
    const withoutQrHtml = renderToStaticMarkup(
      <Top20PosterModal poster={SAMPLE_POSTER} onDismiss={() => {}} defaultIncludeQr={false} />,
    );
    expect(withoutQrHtml).not.toMatch(/data-testid="top20-qr-toggle"[^>]*checked=""/);
    expect(withoutQrHtml).not.toContain('data-testid="poster-qr-svg"');
    expect(withoutQrHtml).not.toContain('data-testid="poster-qr-svg-footer"');

    // Synchronous QR geometry sanity check
    const qrGeo = buildQrSvgGeometry('https://cs-career-sim.pages.dev', 2);
    expect(qrGeo.moduleSize).toBeGreaterThanOrEqual(21);
    expect(qrGeo.viewBoxSize).toBe(qrGeo.moduleSize + 4);
    expect(qrGeo.pathData.startsWith('M')).toBe(true);
  });

  it('calls mocked html-to-image toPng with exact poster DOM node and triggers high-res PNG download', async () => {
    const mockDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA';
    toPngMock.mockResolvedValue(mockDataUrl);

    const anchorMock = {
      download: '',
      href: '',
      rel: '',
      click: vi.fn(),
      remove: vi.fn(),
    };
    const appendChildMock = vi.fn();
    vi.stubGlobal('document', {
      fonts: { ready: Promise.resolve() },
      createElement: vi.fn(() => anchorMock),
      body: { appendChild: appendChildMock },
    });

    const fakePosterNode = { id: 'poster-canvas-node' } as unknown as HTMLElement;
    const resultUrl = await exportTop20PosterNode(fakePosterNode, SAMPLE_POSTER);

    expect(resultUrl).toBe(mockDataUrl);
    expect(toPngMock).toHaveBeenCalledTimes(1);
    expect(toPngMock).toHaveBeenCalledWith(fakePosterNode, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: '#0c0d0f',
    });
    expect(anchorMock.download).toBe(sanitizeExportFilename('hltv-top20-2026-rank3-donkClone'));
    expect(anchorMock.href).toBe(mockDataUrl);
    expect(appendChildMock).toHaveBeenCalledWith(anchorMock);
    expect(anchorMock.click).toHaveBeenCalledTimes(1);
    expect(anchorMock.remove).toHaveBeenCalledTimes(1);
  });

  it('enforces DESIGN.md zero-Emoji and zero-em-dash redlines across poster and export source files', () => {
    const files = [
      join(__dirname, '..', 'Top20PosterModal.tsx'),
      join(__dirname, '..', 'ShareQrFooter.tsx'),
      join(__dirname, '..', 'archiveHelpers.ts'),
      join(__dirname, '..', '..', 'utils', 'exportImage.ts'),
    ];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(EMOJI_PATTERN.test(content)).toBe(false);
      expect(content).not.toContain('—');
    }

    const html = renderToStaticMarkup(
      <Top20PosterModal poster={SAMPLE_POSTER} onDismiss={() => {}} />,
    );
    expect(EMOJI_PATTERN.test(html)).toBe(false);
    expect(html).not.toContain('—');
  });
});
