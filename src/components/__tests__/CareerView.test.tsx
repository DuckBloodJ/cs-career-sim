import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMOJI_PATTERN } from '../../engine';
import { createCareerStore, createMetaStore } from '../../store';
import type { CareerLogEntry, HltvTop20PosterData } from '../../types';
import {
  AUTO_PLAY_INTERVAL_MS,
  CareerView,
  LogStream,
  extractDestinyHighlight,
  getAutoPlayDelayMs,
  getAutoPlayMode,
  isSecondaryTimelineEntry,
} from '../CareerView';
import { RouletteWheelModal } from '../RouletteWheelModal';
import { Top20PosterModal } from '../Top20PosterModal';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function extractLogIdsInDomOrder(html: string): string[] {
  const matches = [...html.matchAll(/data-log-id="([^"]+)"/g)];
  return matches.map((m) => m[1]!);
}

function extractLogYearsInDomOrder(html: string): number[] {
  const matches = [...html.matchAll(/data-log-year="(\d+)"/g)];
  return matches.map((m) => Number(m[1]!));
}

describe('CareerView: reverse-chronological log stream & year review navigation', () => {
  it('renders newest event first in DOM, switches cleanly to historical years, and restores live current-year stream', () => {
    const careerStore = createCareerStore(createMetaStore(null));
    careerStore.getState().startCareer({
      mode: 'destiny',
      seed: 20260701,
      playerId: 'wireAce',
      region: 'EU',
      countryCode: 'FR',
      tRole: 'Trader',
      ctRole: 'Rotator',
      isIGL: false,
      debutYear: 2024,
      debutAge: 19,
      initialTeamId: 'vitality',
    });

    // Advance across multiple nodes into at least 2025 with >= 2 events in current year
    let guard = 0;
    while (guard < 80) {
      const s = careerStore.getState();
      if (s.view === 'summary') break;
      if (s.view === 'final') {
        const pendingTactics = s.career?.activeFinal?.pendingTacticalDecision;
        careerStore.getState().advanceStep(
          pendingTactics ? { tacticalChoiceId: pendingTactics.options[0]!.id } : undefined,
        );
      } else {
        careerStore.getState().advanceStep();
      }
      const next = careerStore.getState();
      const curYear = next.career?.currentDate.year ?? 2024;
      if (
        next.view === 'career' &&
        next.yearsVisited.length >= 2 &&
        (next.logsByYear[curYear]?.length ?? 0) >= 2
      ) {
        break;
      }
      guard += 1;
    }

    const activeState = careerStore.getState();
    expect(activeState.view).toBe('career');
    expect(activeState.yearsVisited.length).toBeGreaterThanOrEqual(2);

    const firstYear = activeState.yearsVisited[0]!;
    const currentYear = activeState.career!.currentDate.year;
    expect(currentYear).toBeGreaterThan(firstYear);

    const currentYearLogs = activeState.logsByYear[currentYear]!;
    expect(currentYearLogs.length).toBeGreaterThanOrEqual(2);

    // 1. Default view renders current year with newest log entry strictly first in DOM
    const currentHtml = renderToStaticMarkup(<CareerView store={careerStore} />);
    const currentDomIds = extractLogIdsInDomOrder(currentHtml);
    const currentDomYears = extractLogYearsInDomOrder(currentHtml);
    expect(currentDomIds).toEqual(currentYearLogs.map((l) => l.id));
    expect(currentDomIds[0]).toBe(currentYearLogs[0]!.id);
    expect(currentDomYears.every((y) => y === currentYear)).toBe(true);
    expect(currentHtml).toContain(`data-year-tab="${firstYear}"`);
    expect(currentHtml).toContain(`data-year-tab="${currentYear}"`);
    expect(currentHtml).toContain('data-current-year="true"');
    expect(currentHtml).toContain('data-testid="player-silhouette"');
    expect(currentHtml).toContain('data-country-flag="FR"');
    expect(currentHtml).toContain('data-team-logo="');
    expect(currentHtml).toContain('data-testid="autoplay-speed-control"');
    expect(currentHtml).toContain('data-autoplay-mode="paused"');
    expect(currentHtml).toContain('data-autoplay-mode="1x"');
    expect(currentHtml).toContain('data-autoplay-mode="2x"');

    // 2. Switching to historical year renders ONLY that historical year's reverse-chronological logs
    careerStore.getState().selectYear(firstYear);
    const firstYearLogs = careerStore.getState().logsByYear[firstYear]!;
    expect(firstYearLogs.length).toBeGreaterThanOrEqual(2);
    expect(firstYearLogs[firstYearLogs.length - 1]!.id).toBe('log_1');

    const historyHtml = renderToStaticMarkup(<CareerView store={careerStore} />);
    const historyDomIds = extractLogIdsInDomOrder(historyHtml);
    const historyDomYears = extractLogYearsInDomOrder(historyHtml);
    expect(historyDomIds).toEqual(firstYearLogs.map((l) => l.id));
    expect(historyDomYears.every((y) => y === firstYear)).toBe(true);
    expect(historyDomIds[historyDomIds.length - 1]).toBe('log_1');
    expect(historyHtml).toContain(`正在回看`);
    expect(historyHtml).toContain(`回到当前年份 (${currentYear})`);

    // 3. Switching back to current year restores live stream immediately without data loss
    careerStore.getState().selectYear(currentYear);
    const restoredHtml = renderToStaticMarkup(<CareerView store={careerStore} />);
    expect(extractLogIdsInDomOrder(restoredHtml)).toEqual(currentYearLogs.map((l) => l.id));
    expect(restoredHtml).not.toContain('回到当前年份');
  });
});

describe('CareerView: dual-mode pause hooks (Steer vs Destiny)', () => {
  it('pauses autoPlay and renders interactive DecisionModal on steer choice events, then applies effects and resumes', () => {
    const careerStore = createCareerStore(createMetaStore(null));

    // Find a deterministic steer career encountering a choice-based career_event (e.g. CS2 transition / giant poach / roster coup)
    let hitChoiceEvent = false;
    for (let seedOffset = 0; seedOffset < 15 && !hitChoiceEvent; seedOffset += 1) {
      careerStore.getState().startCareer({
        mode: 'steer',
        seed: 70700 + seedOffset,
        playerId: 'steerCap',
        region: 'EU',
        countryCode: 'DK',
        tRole: 'Trader',
        ctRole: 'Rotator',
        isIGL: false,
        debutYear: 2023,
        debutAge: 26,
        initialTeamId: 'astralis',
        allocatedPoints: { aim: 14, sense: 12, clutch: 10, utility: 8, comms: 8, mentality: 8 },
        talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
      });
      careerStore.getState().setAutoPlay(true);

      for (let step = 0; step < 50; step += 1) {
        const s = careerStore.getState();
        if (s.view === 'summary') break;
        if (s.view === 'final') {
          const t = s.career?.activeFinal?.pendingTacticalDecision;
          careerStore.getState().advanceStep(t ? { tacticalChoiceId: t.options[0]!.id } : undefined);
          continue;
        }
        if (s.career?.pendingDecision) {
          if (s.career.pendingDecision.kind === 'career_event') {
            hitChoiceEvent = true;
            break;
          }
          // Resolve non-event decision and keep stepping until a career_event decision hits
          careerStore.getState().advanceStep({
            decisionChoiceId: s.career.pendingDecision.options[0]!.id,
          });
          careerStore.getState().setAutoPlay(true);
          continue;
        }
        careerStore.getState().advanceStep();
      }
    }

    expect(hitChoiceEvent).toBe(true);
    const pausedState = careerStore.getState();
    const pending = pausedState.career!.pendingDecision!;
    expect(pending.kind).toBe('career_event');
    expect(pending.options.length).toBeGreaterThanOrEqual(2);
    // Auto-play MUST automatically pause when a steer decision arrives
    expect(pausedState.autoPlay).toBe(false);

    // Calling advanceStep without a choice keeps blocking cleanly
    const blockedRes = careerStore.getState().advanceStep();
    expect(blockedRes?.kind).toBe('decision_required');
    expect(careerStore.getState().career?.pendingDecision?.id).toBe(pending.id);

    // Rendered CareerView shows DecisionModal with every option and zero raw {placeholder} leaks
    const modalHtml = renderToStaticMarkup(<CareerView store={careerStore} />);
    expect(modalHtml).toContain('data-testid="career-decision-modal"');
    for (const opt of pending.options) {
      expect(modalHtml).toContain(`data-decision-option="${opt.id}"`);
      expect(modalHtml).toContain(opt.label);
    }
    expect(modalHtml).not.toMatch(/\{(id|team|opp|map|teammate|rating)\}/);

    // Selecting option 0 resolves decision, applies effects, writes log, and unlocks progression
    const chosenId = pending.options[0]!.id;
    const prevGapCount = pausedState.career!.gapEvents.length;
    const resolved = careerStore.getState().advanceStep({ decisionChoiceId: chosenId });
    expect(resolved).not.toBeNull();
    expect(resolved?.resolvedDecision?.choiceId).toBe(chosenId);
    expect(careerStore.getState().career?.pendingDecision).toBeNull();
    expect(careerStore.getState().career!.gapEvents.length).toBe(prevGapCount + 1);

    const afterModalHtml = renderToStaticMarkup(<CareerView store={careerStore} />);
    expect(afterModalHtml).not.toContain('data-testid="career-decision-modal"');
  });

  it('never blocks Destiny mode on choice events and extracts compact rolling highlights cleanly', () => {
    const careerStore = createCareerStore(createMetaStore(null));
    careerStore.getState().startCareer({
      mode: 'destiny',
      seed: 99123,
      playerId: 'fateRoll',
      region: 'APAC',
      countryCode: 'CN',
      debutYear: 2023,
      debutAge: 26,
      initialTeamId: 'tyloo',
    });

    careerStore.getState().setAutoPlay(true);
    let sawHighlight = false;
    let steps = 0;

    while (careerStore.getState().view !== 'summary' && steps < 180) {
      const prevCareer = careerStore.getState().career!;
      const res = careerStore.getState().advanceStep();
      if (!res) break;

      // Destiny mode must NEVER pause on pendingDecision
      expect(careerStore.getState().career?.pendingDecision).toBeNull();

      const hl = extractDestinyHighlight(prevCareer, res);
      if (hl) {
        sawHighlight = true;
        const spinningWheelHtml = renderToStaticMarkup(
          <RouletteWheelModal highlight={hl} muted initialPhase="spinning" onDismiss={() => {}} />,
        );
        expect(spinningWheelHtml).toContain('data-testid="roulette-wheel-modal"');
        expect(spinningWheelHtml).toContain('data-testid="wheel-skip-btn"');
        expect(spinningWheelHtml).toContain(hl.finalText);

        const lockedWheelHtml = renderToStaticMarkup(
          <RouletteWheelModal highlight={hl} muted initialPhase="locked" onDismiss={() => {}} />,
        );
        expect(lockedWheelHtml).toContain('data-testid="wheel-confirm-btn"');
        expect(lockedWheelHtml).toContain(hl.finalText);
      }

      if (careerStore.getState().view === 'career') {
        expect(careerStore.getState().autoPlay).toBe(true);
      }
      steps += 1;
    }

    expect(careerStore.getState().view).toBe('summary');
    expect(sawHighlight).toBe(true);
  });
});

describe('CareerView: four-tier semantic borders, quotes, Top20 modal, and DESIGN.md redlines', () => {
  it('renders all 4 severity card tiers, indented community quotes, and Top20 quick modal with zero emoji or em-dash', () => {
    const sampleEntries: CareerLogEntry[] = [
      {
        id: 'log_major',
        year: 2026,
        date: { year: 2026, month: 6, period: 'mid' },
        kind: 'tournament',
        severity: 'major',
        title: 'IEM 科隆 2026 - 冠军 / MVP',
        body: '在大教堂舞台打出统治级表现，成功捧起科隆冠军奖杯。',
        rating: 1.34,
        placement: '1st',
        quotes: [
          { source: 'tieba', prefix: '[贴吧热评]', text: '这就是大场馆战神的含金量。' },
          { source: 'hltv', prefix: '[HLTV 网友]', text: 'Easy MVP performance on the big stage.' },
        ],
      },
      {
        id: 'log_t1',
        year: 2026,
        date: { year: 2026, month: 4, period: 'early' },
        kind: 'tournament',
        severity: 't1',
        title: 'ESL Pro League S23 - 四强',
        body: '小组赛稳步晋级，淘汰赛惜败强敌止步四强。',
        rating: 1.09,
        placement: '3rd-4th',
        quotes: [],
      },
      {
        id: 'log_neg',
        year: 2026,
        date: { year: 2026, month: 3, period: 'mid' },
        kind: 'qualifier_failed',
        severity: 'negative',
        title: 'BLAST 公开预选 - 预选出局',
        body: '关键图频频失误，遗憾无缘正赛。',
        rating: 0.78,
        placement: 'QualifierFailed',
        quotes: [],
      },
      {
        id: 'log_t2',
        year: 2026,
        date: { year: 2026, month: 2, period: 'early' },
        kind: 'tournament',
        severity: 't2',
        title: 'CCT 欧洲系列赛 - 冠军',
        body: '常规区域赛轻松夺冠。',
        rating: 1.18,
        placement: '1st',
        quotes: [],
      },
      {
        id: 'log_secondary_news',
        year: 2026,
        date: { year: 2026, month: 1, period: 'mid' },
        kind: 'gap_event',
        severity: 'event',
        title: '旁观历史新闻 - 阵容更迭',
        body: '休赛期多支欧洲豪门完成阵容重组，社区热议新赛季格局。',
        quotes: [],
      },
    ];

    const streamHtml = renderToStaticMarkup(
      <LogStream year={2026} entries={sampleEntries} skipAnimations />,
    );
    expect(extractLogIdsInDomOrder(streamHtml)).toEqual([
      'log_major',
      'log_t1',
      'log_neg',
      'log_t2',
      'log_secondary_news',
    ]);
    expect(streamHtml).toContain('border-l-[var(--accent-gold)]');
    expect(streamHtml).toContain('border-l-[var(--accent-blue)]');
    expect(streamHtml).toContain('border-l-[var(--accent-red)]');
    expect(streamHtml).toContain('[贴吧热评]');
    expect(streamHtml).toContain('[HLTV 网友]');
    expect(streamHtml).toContain('RTG 1.18');
    // Verify primary vs indented secondary timeline hierarchy (ml-7)
    expect(isSecondaryTimelineEntry(sampleEntries[0]!)).toBe(false);
    expect(isSecondaryTimelineEntry(sampleEntries[4]!)).toBe(true);
    expect(streamHtml).toContain('data-log-id="log_major" data-log-year="2026" data-log-severity="major" data-log-tier="primary"');
    expect(streamHtml).toMatch(/data-log-id="log_secondary_news"[^>]*data-log-tier="secondary"[^>]*class="[^"]*ml-7/);
    // Verify 1x / 2x / paused playback speed helpers align with V2_SPEC timing budget
    expect(AUTO_PLAY_INTERVAL_MS['1x']).toBe(1600);
    expect(AUTO_PLAY_INTERVAL_MS['2x']).toBe(800);
    expect(getAutoPlayMode(false, 2)).toBe('paused');
    expect(getAutoPlayMode(true, 1)).toBe('1x');
    expect(getAutoPlayMode(true, 2)).toBe('2x');
    expect(getAutoPlayDelayMs(1, false)).toBe(1600);
    expect(getAutoPlayDelayMs(2, false)).toBe(800);
    expect(getAutoPlayDelayMs(2, true)).toBe(AUTO_PLAY_INTERVAL_MS.skip);
    expect(EMOJI_PATTERN.test(streamHtml)).toBe(false);
    expect(streamHtml).not.toContain('—');

    const poster: HltvTop20PosterData = {
      year: 2026,
      rank: 3,
      annualScore: 91.4,
      gameVersion: 'CS2',
      playerId: 'wireAce',
      countryCode: 'FR',
      age: 21,
      teamId: 'vitality',
      teamName: 'Team Vitality',
      teamShortName: 'VIT',
      mvpAwards: ['IEM 科隆 2026'],
      evpAwards: ['EPL S23'],
      notableTeamAchievements: { first: ['IEM 科隆 2026'], second: [], third: ['EPL S23'] },
      personalStats: [
        { key: 'rating', label: 'RATING', value: 1.24, average: 1.06, formattedValue: '1.24', min: 0.8, max: 1.4, highlight: true },
        { key: 'adr', label: 'ADR', value: 84.2, average: 74, formattedValue: '84.2', min: 55, max: 100 },
        { key: 'kast', label: 'KAST', value: 74.5, average: 70, formattedValue: '74.5%', min: 55, max: 85 },
      ],
      notableStats: [{ label: '1.30 rating at Big Events', rankLabel: '#3' }],
    };
    const modalHtml = renderToStaticMarkup(
      <Top20PosterModal poster={poster} onDismiss={() => {}} />,
    );
    expect(modalHtml).toContain('HLTV TOP 20 PLAYERS OF 2026');
    expect(modalHtml).toContain('#3');
    expect(modalHtml).toContain('继续下一赛季');
    expect(EMOJI_PATTERN.test(modalHtml)).toBe(false);
    expect(modalHtml).not.toContain('—');

    // Regression: when both Top20 modal and a Steer pendingDecision occur together,
    // CareerView queues them so only one aria-modal dialog mounts at a time.
    const queuedStore = createCareerStore(createMetaStore(null));
    const started = queuedStore.getState().startCareer({
      mode: 'steer',
      seed: 202609,
      playerId: 'queuePro',
      region: 'EU',
      countryCode: 'FR',
      tRole: 'Trader',
      ctRole: 'Rotator',
      isIGL: false,
      debutYear: 2025,
      debutAge: 21,
      initialTeamId: 'vitality',
      allocatedPoints: { aim: 12, sense: 10, clutch: 10, utility: 10, comms: 9, mentality: 9 },
      talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
    });
    queuedStore.setState({
      activeTop20Modal: poster,
      career: {
        ...started,
        pendingDecision: {
          id: 'transfer_2026',
          kind: 'transfer',
          date: { year: 2026, month: 1, period: 'early' },
          title: '休赛期转会报价：选择留队或加盟新东家',
          options: [
            { id: 'vitality', label: '续约留在 Team Vitality', autoWeight: 50 },
            { id: 'faze', label: '加盟 FaZe Clan', autoWeight: 50 },
          ],
        },
      },
    });

    const firstModalHtml = renderToStaticMarkup(<CareerView store={queuedStore} />);
    expect(firstModalHtml.match(/aria-modal="true"/g)).toHaveLength(1);
    expect(firstModalHtml).toContain('data-testid="top20-poster-modal"');
    expect(firstModalHtml).not.toContain('data-testid="career-decision-modal"');

    queuedStore.getState().dismissTop20Modal();
    const secondModalHtml = renderToStaticMarkup(<CareerView store={queuedStore} />);
    expect(secondModalHtml.match(/aria-modal="true"/g)).toHaveLength(1);
    expect(secondModalHtml).not.toContain('data-testid="top20-poster-modal"');
    expect(secondModalHtml).toContain('data-testid="career-decision-modal"');
    expect(secondModalHtml).toContain('data-team-logo="vitality"');
    expect(secondModalHtml).toContain('data-team-logo="faze"');

    // Regression: RouletteWheelModal honors blue accent on transfer highlights and extracts involved historical events
    const blueWheelHtml = renderToStaticMarkup(
      <RouletteWheelModal
        highlight={{
          id: 'transfer_2026_faze',
          kind: 'transfer',
          tag: 'TRANSFER ROLL',
          label: '休赛期转会转盘',
          prompt: 'Team Vitality 合同节点已至，转会市场正在抽取新东家。',
          options: [
            { label: '续约 Team Vitality', isSelected: false },
            { label: '加盟 FaZe Clan', isSelected: true },
          ],
          decoys: ['续约 Team Vitality', '试训国际纵队'],
          finalText: '加盟 FaZe Clan',
          accent: 'blue',
        }}
        muted
        initialPhase="locked"
        onDismiss={() => {}}
      />,
    );
    expect(blueWheelHtml).toContain('data-wheel-accent="blue"');
    expect(blueWheelHtml).toContain('border-[var(--accent-blue)]');
    expect(blueWheelHtml).toContain('加盟 FaZe Clan');

    // Involved historical event in destiny mode produces a gold RouletteWheelModal highlight
    const histHighlight = extractDestinyHighlight(
      { ...started, modeConfig: { ...started.modeConfig, mode: 'destiny' } },
      {
        state: started,
        kind: 'tournament_completed',
        gapEvents: [
          {
            date: { year: 2020, month: 8, period: 'late' },
            eventId: 'hist_2020_hunden_bug',
            choiceId: 'cooperate_esic',
            effectsApplied: { mentality: 2 },
            context: { teamId: 'heroic', rating: 1.05 },
            historical: {
              mode: 'involved',
              title: '2020 教练视角 Bug 丑闻',
              text: '配合调查保住清白。',
              scope: 'team_specific',
            },
          },
        ],
      },
    );
    expect(histHighlight).not.toBeNull();
    expect(histHighlight!.kind).toBe('historical_event');
    expect(histHighlight!.tag).toBe('HISTORICAL FATE');
    expect(histHighlight!.accent).toBe('gold');

    // Regression: refusing retirement when no club offers a contract logs unemployment accurately
    const unemployedStore = createCareerStore(createMetaStore(null));
    const vetStart = unemployedStore.getState().startCareer({
      mode: 'steer',
      seed: 314159,
      playerId: 'oldGuard',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'Entry',
      ctRole: 'Anchor',
      isIGL: false,
      debutYear: 2024,
      debutAge: 39,
      initialTeamId: 'tyloo',
      allocatedPoints: { aim: 10, sense: 10, clutch: 10, utility: 10, comms: 10, mentality: 10 },
      talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
    });
    unemployedStore.setState({
      career: {
        ...vetStart,
        benched: true,
        yearsRefusedRetirement: 4,
        recentRatings: [0.65, 0.68],
        player: {
          ...vetStart.player,
          age: 40,
          attributes: { aim: 25, sense: 25, clutch: 25, utility: 25, comms: 25, mentality: 25 },
          hidden: { potential: 10, attitude: 10, aura: 10, metaFit: 10 },
        },
        pendingDecision: {
          id: 'retirement_2025',
          kind: 'retirement',
          date: { year: 2025, month: 1, period: 'early' },
          title: '已满 40 岁，是否选择体面挂鼠退役？',
          options: [
            { id: 'retire_now', label: '体面退役', autoWeight: 70 },
            { id: 'keep_grinding', label: '拒绝挂鼠', autoWeight: 30 },
          ],
        },
      },
    });
    const vetResult = unemployedStore.getState().advanceStep({ decisionChoiceId: 'keep_grinding' });
    expect(vetResult?.kind).toBe('career_finished');
    expect(vetResult?.state.retirementReason).toBe('unemployed');
    const vetLogs = unemployedStore.getState().logsByYear[vetResult!.state.currentDate.year] ?? [];
    const vetRefuseLog = vetLogs.find((l) => l.kind === 'gap_event');
    expect(vetRefuseLog?.severity).toBe('negative');
    expect(vetRefuseLog?.title).toContain('无人问津');

    // Static scan of component source files for zero em-dash and zero Emoji
    const checkedFiles = [
      join(__dirname, '..', 'RadarChart.tsx'),
      join(__dirname, '..', 'radarGeometry.ts'),
      join(__dirname, '..', 'WelcomeView.tsx'),
      join(__dirname, '..', 'SetupView.tsx'),
      join(__dirname, '..', 'RouletteSetupView.tsx'),
      join(__dirname, '..', 'RouletteWheelModal.tsx'),
      join(__dirname, '..', 'MechanicalReel.tsx'),
      join(__dirname, '..', 'CareerView', 'CareerView.tsx'),
      join(__dirname, '..', 'CareerView', 'PlayerSidebar.tsx'),
      join(__dirname, '..', 'CareerView', 'LogStream.tsx'),
      join(__dirname, '..', 'CareerView', 'DecisionModal.tsx'),
      join(__dirname, '..', 'CareerView', 'careerHelpers.ts'),
    ];
    for (const file of checkedFiles) {
      const content = readFileSync(file, 'utf8');
      expect(EMOJI_PATTERN.test(content)).toBe(false);
      expect(content).not.toContain('—');
    }
  });
});
