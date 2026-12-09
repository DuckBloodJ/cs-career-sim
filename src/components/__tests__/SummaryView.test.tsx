import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMOJI_PATTERN, createRng, evaluateCareerSummary } from '../../engine';
import { createCareerStore, createMetaStore } from '../../store';
import type { CareerStepInput } from '../../types';
import { sanitizeExportFilename } from '../../utils/exportImage';
import { exportSummaryCardNode, resolveCareerEndingMeta } from '../archiveHelpers';
import { SummaryView } from '../SummaryView';
import type { WorldlineStatsState } from '../useWorldlineStats';

const { toPngMock } = vi.hoisted(() => ({
  toPngMock: vi.fn<() => Promise<string>>(),
}));

vi.mock('html-to-image', () => ({
  toPng: toPngMock,
}));

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

afterEach(() => {
  toPngMock.mockReset();
  vi.unstubAllGlobals();
});

function buildFinishedStore(options: {
  mode?: 'steer' | 'destiny';
  seed: number;
  debutYear: number;
  debutAge: number;
  initialTeamId: string;
  playerId: string;
  countryCode: string;
  region: 'EU' | 'CIS' | 'APAC' | 'AM';
}) {
  const metaStore = createMetaStore(null);
  const careerStore = createCareerStore(metaStore);
  careerStore.getState().startCareer({
    mode: options.mode ?? 'destiny',
    seed: options.seed,
    playerId: options.playerId,
    realName: 'Archive Tester',
    region: options.region,
    countryCode: options.countryCode,
    tRole: 'AWPer',
    ctRole: 'AWPer',
    isIGL: false,
    debutYear: options.debutYear,
    debutAge: options.debutAge,
    initialTeamId: options.initialTeamId,
    allocatedPoints: { aim: 18, sense: 12, clutch: 10, utility: 6, comms: 7, mentality: 7 },
    talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
  });

  let guard = 0;
  while (careerStore.getState().view !== 'summary' && guard < 240) {
    const s = careerStore.getState();
    const input: CareerStepInput = {};
    if (s.career?.pendingDecision) {
      input.decisionChoiceId = s.career.pendingDecision.options[0]!.id;
    }
    if (s.career?.activeFinal?.pendingTacticalDecision) {
      input.tacticalChoiceId = s.career.activeFinal.pendingTacticalDecision.options[0]!.id;
    }
    const res = careerStore.getState().advanceStep(input);
    if (!res) break;
    guard += 1;
  }

  return { careerStore, metaStore };
}

describe('SummaryView: conventional retirement vs 2027 timeline-cap ending states', () => {
  it('renders conventional retirement archive cleanly with seal, team timeline, peak radar, epitaph, and achievements', () => {
    const metaStore = createMetaStore(null);
    const careerStore = createCareerStore(metaStore);
    const started = careerStore.getState().startCareer({
      mode: 'steer',
      seed: 90901,
      playerId: 'vetLegend',
      realName: 'Oleksandr Vet',
      region: 'EU',
      countryCode: 'UA',
      tRole: 'AWPer',
      ctRole: 'AWPer',
      isIGL: false,
      debutYear: 2024,
      debutAge: 34,
      initialTeamId: 'navi',
      allocatedPoints: { aim: 16, sense: 12, clutch: 12, utility: 6, comms: 7, mentality: 7 },
      talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
    });

    // Force graceful retirement prompt and resolve it through the real store
    careerStore.setState({
      career: {
        ...started,
        teamHistory: [
          { teamId: 'navi', fromYear: 2019, toYear: 2023 },
          { teamId: 'vitality', fromYear: 2024, toYear: 2025 },
        ],
        currentTeamId: 'vitality',
        pendingDecision: {
          id: 'retirement_2025',
          kind: 'retirement',
          date: { year: 2025, month: 1, period: 'early' },
          title: '已满 35 岁，是否体面挂鼠退役？',
          options: [
            { id: 'retire_now', label: '体面退役，定格生涯高光', autoWeight: 60 },
            { id: 'keep_grinding', label: '拒绝挂鼠，继续打', autoWeight: 40 },
          ],
        },
      },
    });

    const stepRes = careerStore.getState().advanceStep({ decisionChoiceId: 'retire_now' });
    expect(stepRes?.kind).toBe('career_finished');
    expect(careerStore.getState().view).toBe('summary');
    expect(careerStore.getState().career?.retirementReason).toBe('graceful_retirement');

    const html = renderToStaticMarkup(<SummaryView store={careerStore} />);
    expect(html).toContain('data-ending-type="graceful_retirement"');
    expect(html).toContain('体面挂鼠退役');
    expect(html).toContain('vetLegend');
    expect(html).toContain('data-country-flag="UA"');
    expect(html).not.toContain('[UA]');
    expect(html).toContain('data-team-logo="navi"');
    expect(html).toContain('data-team-logo="vitality"');
    expect(html).not.toContain('<img');
    expect(html).toContain('data-testid="summary-career-seal"');
    expect(html).toContain(careerStore.getState().summary!.seal);
    expect(html).toContain('data-testid="summary-team-timeline"');
    expect(html).toContain('Natus Vincere');
    expect(html).toContain('Team Vitality');
    expect(html).toContain('data-testid="summary-peak-radar"');
    expect(html).toContain('data-testid="radar-data-polygon"');
    expect(html).toContain('data-testid="summary-epitaph"');
    expect(html).toContain(careerStore.getState().summary!.epitaph.text);
    expect(html).toContain('data-testid="summary-achievements"');
    expect(html).toContain('重开新的一局');
  });

  it('renders 2027 hard timeline-cap states ("未完待续：现役封神" and "未完待续：未来可期") and online/offline worldline rates accurately', () => {
    const { careerStore } = buildFinishedStore({
      mode: 'destiny',
      seed: 202709,
      debutYear: 2026,
      debutAge: 18,
      initialTeamId: 'vitality',
      playerId: 'wonderkid27',
      countryCode: 'CN',
      region: 'APAC',
    });

    const state = careerStore.getState();
    expect(state.view).toBe('summary');
    expect(state.career?.retirementReason).toBe('timeline_cap_2027');

    // Test Case 1: Active Legend -> "未完待续：现役封神" with online worldline stats
    const legendCareer = {
      ...state.career!,
      retirementReason: 'timeline_cap_2027' as const,
      activeLegendStatus: 'active_legend' as const,
    };
    const legendSummary = evaluateCareerSummary(legendCareer, state.hltvHistory, createRng(77));
    careerStore.setState({ career: legendCareer, summary: legendSummary });

    const onlineStats: WorldlineStatsState = {
      status: 'online',
      data: {
        totalCareers: 10000,
        achievements: {
          active_legend_2027: 1420,
          cncs_major_champion: 310,
        },
      },
    };
    const legendHtml = renderToStaticMarkup(
      <SummaryView store={careerStore} worldlineStats={onlineStats} />,
    );
    expect(resolveCareerEndingMeta(legendCareer).title).toBe('未完待续：现役封神');
    expect(legendHtml).toContain('data-ending-type="timeline_cap_2027"');
    expect(legendHtml).toContain('未完待续：现役封神');
    expect(legendHtml).toContain('ACTIVE LEGEND');
    expect(legendHtml).toContain('data-summary-achievement="active_legend_2027"');
    expect(legendHtml).toContain('全球达成率 14.2%');

    // Offline graceful degradation displays local unlock without error
    const offlineLegendHtml = renderToStaticMarkup(
      <SummaryView store={careerStore} worldlineStats={{ status: 'offline', data: null }} />,
    );
    expect(offlineLegendHtml).toContain('本地已解锁 · 统计离线');

    // Test Case 2: Rising Prospect -> "未完待续：未来可期"
    const prospectCareer = {
      ...state.career!,
      retirementReason: 'timeline_cap_2027' as const,
      activeLegendStatus: 'rising_prospect' as const,
    };
    const prospectSummary = evaluateCareerSummary(prospectCareer, state.hltvHistory, createRng(88));
    careerStore.setState({ career: prospectCareer, summary: prospectSummary });

    const prospectHtml = renderToStaticMarkup(<SummaryView store={careerStore} />);
    expect(resolveCareerEndingMeta(prospectCareer).title).toBe('未完待续：未来可期');
    expect(prospectHtml).toContain('未完待续：未来可期');
    expect(prospectHtml).toContain('RISING PROSPECT');
  });
});

describe('SummaryView: QR toggle, PNG long-card export & restart persistence loop', () => {
  it('defaults QR toggle ON inside export canvas, removes QR when OFF, exports via mocked toPng, and resets cleanly to SetupView while preserving Hall of Fame & achievements', async () => {
    const { careerStore, metaStore } = buildFinishedStore({
      mode: 'destiny',
      seed: 202799,
      debutYear: 2025,
      debutAge: 20,
      initialTeamId: 'vitality',
      playerId: 'exportStar',
      countryCode: 'FR',
      region: 'EU',
    });

    expect(careerStore.getState().view).toBe('summary');
    const finishedCareer = careerStore.getState().career!;
    const finishedSummary = careerStore.getState().summary!;

    // 1. Default render: QR checked ON and rendered inside summary-export-canvas
    const withQrHtml = renderToStaticMarkup(<SummaryView store={careerStore} />);
    expect(withQrHtml).toMatch(/data-testid="summary-qr-toggle"[^>]*checked=""/);
    expect(withQrHtml).toContain('data-testid="summary-qr-svg"');
    const canvasStart = withQrHtml.indexOf('data-testid="summary-export-canvas"');
    const qrIndex = withQrHtml.indexOf('data-testid="summary-qr-svg"');
    const controlsStart = withQrHtml.indexOf('data-testid="summary-export-controls"');
    expect(canvasStart).toBeGreaterThan(-1);
    expect(qrIndex).toBeGreaterThan(canvasStart);
    expect(controlsStart).toBeGreaterThan(qrIndex);

    // 2. Unchecked QR removes SVG cleanly from export canvas
    const withoutQrHtml = renderToStaticMarkup(
      <SummaryView store={careerStore} defaultIncludeQr={false} />,
    );
    expect(withoutQrHtml).not.toMatch(/data-testid="summary-qr-toggle"[^>]*checked=""/);
    expect(withoutQrHtml).not.toContain('data-testid="summary-qr-svg"');

    // 3. Mock html-to-image toPng export call
    const mockDataUrl = 'data:image/png;base64,SUMMARY_PNG_MOCK';
    toPngMock.mockResolvedValue(mockDataUrl);
    const anchorMock = {
      download: '',
      href: '',
      rel: '',
      click: vi.fn(),
      remove: vi.fn(),
    };
    vi.stubGlobal('document', {
      fonts: { ready: Promise.resolve() },
      createElement: vi.fn(() => anchorMock),
      body: { appendChild: vi.fn() },
    });

    const fakeSummaryNode = { id: 'summary-card-node' } as unknown as HTMLElement;
    const resultUrl = await exportSummaryCardNode(fakeSummaryNode, finishedCareer);
    expect(resultUrl).toBe(mockDataUrl);
    expect(toPngMock).toHaveBeenCalledWith(fakeSummaryNode, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: '#12161b',
    });
    expect(anchorMock.download).toBe(
      sanitizeExportFilename(
        `cs-career-summary-${finishedCareer.player.id}-${finishedCareer.currentDate.year}`,
      ),
    );
    expect(anchorMock.click).toHaveBeenCalledTimes(1);

    // 4. Verify Hall of Fame & achievements are synced to metaStore before restart
    expect(metaStore.getState().hallOfFame).toHaveLength(1);
    expect(metaStore.getState().hallOfFame[0]!.playerId).toBe('exportStar');
    for (const achId of finishedSummary.unlockedAchievementIds) {
      expect(metaStore.getState().unlockedAchievementIds).toContain(achId);
    }

    // 5. Clicking "重开新的一局" (resetCareer) resets careerStore back to WelcomeView while keeping metaStore persistence intact
    careerStore.getState().resetCareer();
    expect(careerStore.getState().view).toBe('welcome');
    expect(careerStore.getState().career).toBeNull();
    expect(careerStore.getState().summary).toBeNull();
    expect(careerStore.getState().activeTop20Modal).toBeNull();
    expect(careerStore.getState().completedFinal).toBeNull();
    expect(metaStore.getState().hallOfFame).toHaveLength(1);
    expect(metaStore.getState().hallOfFame[0]!.playerId).toBe('exportStar');
    for (const achId of finishedSummary.unlockedAchievementIds) {
      expect(metaStore.getState().unlockedAchievementIds).toContain(achId);
    }
  });

  it('enforces DESIGN.md zero-Emoji and zero-em-dash redlines in SummaryView source and rendered HTML', () => {
    const summarySrc = readFileSync(join(__dirname, '..', 'SummaryView.tsx'), 'utf8');
    expect(EMOJI_PATTERN.test(summarySrc)).toBe(false);
    expect(summarySrc).not.toContain('—');

    const { careerStore } = buildFinishedStore({
      mode: 'destiny',
      seed: 202715,
      debutYear: 2026,
      debutAge: 22,
      initialTeamId: 'faze',
      playerId: 'cleanCheck',
      countryCode: 'DK',
      region: 'EU',
    });
    const html = renderToStaticMarkup(<SummaryView store={careerStore} />);
    expect(EMOJI_PATTERN.test(html)).toBe(false);
    expect(html).not.toContain('—');
  });
});
