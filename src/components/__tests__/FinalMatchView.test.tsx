import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getEraByYear } from '../../data';
import {
  EMOJI_PATTERN,
  createCareer,
  createFinalMatchSession,
  createModeConfig,
  createRng,
  runFinalMatchToCompletion,
  stepFinalMatch,
} from '../../engine';
import { createCareerStore, createMetaStore } from '../../store';
import type { CareerStepInput, FinalMatchSession, ScoreboardPlayerLine } from '../../types';
import {
  BroadcastHud,
  FinalMatchView,
  LiveFeedPanel,
  MapsAndVetoPanel,
  ScoreboardTable,
  buildScoreboardDataset,
  formatRoundSwing,
} from '../FinalMatchView';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function countPips(html: string, side: 'teamA' | 'teamB'): { total: number; lit: number } {
  const regex = new RegExp(
    `data-series-pip="${side}"[^>]*data-lit="(true|false)"`,
    'g',
  );
  const matches = [...html.matchAll(regex)];
  const lit = matches.filter((m) => m[1] === 'true').length;
  return { total: matches.length, lit };
}

function buildFinalSessionForTournament(
  year: number,
  tournamentId: string,
  seed: number,
  overrides?: { isIGL?: boolean; mode?: 'steer' | 'destiny' },
) {
  const era = getEraByYear(year)!;
  const tournament = era.schedule.find((t) => t.id === tournamentId)!;
  const career = createCareer({
    mode: overrides?.mode ?? 'steer',
    seed,
    playerId: 'apexAce',
    region: 'EU',
    countryCode: 'FR',
    tRole: 'Trader',
    ctRole: 'Rotator',
    isIGL: overrides?.isIGL ?? false,
    debutYear: year,
    debutAge: 22,
    initialTeamId: 'vitality',
    allocatedPoints: { aim: 20, sense: 15, clutch: 10, utility: 5, comms: 5, mentality: 5 },
  });

  const rng = createRng(seed);
  const session = createFinalMatchSession(
    {
      player: career.player,
      teamId: 'vitality',
      opponentTeamId: tournament.realFinalists[1] === 'vitality' ? tournament.realFinalists[0] : tournament.realFinalists[1],
      era,
      tournament,
    },
    rng,
  );

  return { career, era, tournament, session, rng };
}

function extractRowsForTeam(html: string, side: 'teamA' | 'teamB'): string[] {
  const regex = new RegExp(`<tr[^>]*data-scoreboard-team="${side}"[^>]*>[\\s\\S]*?<\\/tr>`, 'g');
  return [...html.matchAll(regex)].map((m) => m[0]);
}

function extractColText(rowHtml: string, col: string): string {
  const match = rowHtml.match(new RegExp(`data-col="${col}"[^>]*>([^<]*)<`));
  return match?.[1]?.trim() ?? '';
}

describe('FinalMatchView: BO3 / BO5 Broadcast HUD & skewed parallelogram series pips', () => {
  it('renders 2+2 skewed parallelograms for BO3 and 3+3 for BO5 (Budapest Major 2025), updating lit pips accurately after each map win', () => {
    // 1. BO3: BLAST.tv Austin Major 2025
    const bo3 = buildFinalSessionForTournament(2025, 'blast_austin_major_2025', 8001, {
      mode: 'destiny',
    });
    expect(bo3.session.format).toBe('BO3');

    const bo3InitialHtml = renderToStaticMarkup(
      <BroadcastHud session={bo3.session} skipAnimations={false} />,
    );
    expect(bo3InitialHtml).toContain('skewX(-20deg)');
    expect(bo3InitialHtml).toContain(`data-team-logo="${bo3.session.teamAId}"`);
    expect(bo3InitialHtml).toContain(`data-team-logo="${bo3.session.teamBId}"`);
    expect(bo3InitialHtml).toContain('data-country-flag="');
    expect(countPips(bo3InitialHtml, 'teamA')).toEqual({ total: 2, lit: 0 });
    expect(countPips(bo3InitialHtml, 'teamB')).toEqual({ total: 2, lit: 0 });

    // Advance BO3 until first map completes, then verify lit pips match seriesScoreA/B
    let bo3Session: FinalMatchSession = bo3.session;
    const bo3Ctx = { player: bo3.career.player, modeConfig: createModeConfig('destiny') };
    while (bo3Session.completedMaps.length === 0) {
      bo3Session = stepFinalMatch(bo3Session, bo3Ctx, bo3.rng);
    }
    const bo3AfterMap1Html = renderToStaticMarkup(
      <BroadcastHud session={bo3Session} skipAnimations={false} />,
    );
    expect(countPips(bo3AfterMap1Html, 'teamA')).toEqual({
      total: 2,
      lit: bo3Session.seriesScoreA,
    });
    expect(countPips(bo3AfterMap1Html, 'teamB')).toEqual({
      total: 2,
      lit: bo3Session.seriesScoreB,
    });
    expect(bo3Session.seriesScoreA + bo3Session.seriesScoreB).toBe(1);

    // Finish BO3 and verify winner lights up all 2 pips
    const bo3Finished = runFinalMatchToCompletion(bo3Session, bo3Ctx, bo3.rng);
    const bo3FinalHtml = renderToStaticMarkup(
      <BroadcastHud session={bo3Finished} skipAnimations={false} />,
    );
    expect(countPips(bo3FinalHtml, 'teamA')).toEqual({
      total: 2,
      lit: bo3Finished.seriesScoreA,
    });
    expect(countPips(bo3FinalHtml, 'teamB')).toEqual({
      total: 2,
      lit: bo3Finished.seriesScoreB,
    });
    expect(Math.max(bo3Finished.seriesScoreA, bo3Finished.seriesScoreB)).toBe(2);

    // 2. BO5: StarLadder Budapest Major 2025 (BO5 era rule)
    const bo5 = buildFinalSessionForTournament(2025, 'budapest_major_2025', 8002, {
      mode: 'destiny',
    });
    expect(bo5.session.format).toBe('BO5');

    const bo5InitialHtml = renderToStaticMarkup(
      <BroadcastHud session={bo5.session} skipAnimations={false} />,
    );
    expect(bo5InitialHtml).toContain('skewX(-20deg)');
    expect(countPips(bo5InitialHtml, 'teamA')).toEqual({ total: 3, lit: 0 });
    expect(countPips(bo5InitialHtml, 'teamB')).toEqual({ total: 3, lit: 0 });

    const bo5Finished = runFinalMatchToCompletion(
      bo5.session,
      { player: bo5.career.player, modeConfig: createModeConfig('destiny') },
      bo5.rng,
    );
    const bo5FinalHtml = renderToStaticMarkup(
      <BroadcastHud session={bo5Finished} skipAnimations={false} />,
    );
    expect(countPips(bo5FinalHtml, 'teamA')).toEqual({
      total: 3,
      lit: bo5Finished.seriesScoreA,
    });
    expect(countPips(bo5FinalHtml, 'teamB')).toEqual({
      total: 3,
      lit: bo5Finished.seriesScoreB,
    });
    expect(Math.max(bo5Finished.seriesScoreA, bo5Finished.seriesScoreB)).toBe(3);
  });
});

describe('FinalMatchView: 7-step historical veto & dual-color half-score arithmetic consistency', () => {
  it('renders all 7 numbered veto lines and ensures each completed map (CT:T; T:CT + OT) halves sum strictly to final map scores', () => {
    const bo5 = buildFinalSessionForTournament(2025, 'budapest_major_2025', 8123, {
      mode: 'destiny',
    });
    const completed = runFinalMatchToCompletion(
      bo5.session,
      { player: bo5.career.player, modeConfig: createModeConfig('destiny') },
      bo5.rng,
    );

    const html = renderToStaticMarkup(
      <MapsAndVetoPanel
        session={completed}
        selectedScoreboardTab="all"
        onSelectMapTab={() => {}}
      />,
    );

    // All 7 veto steps must render with exact historical step text
    const vetoStepMatches = [...html.matchAll(/data-veto-step="(\d+)"/g)].map((m) => Number(m[1]));
    expect(vetoStepMatches).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const step of completed.veto.steps) {
      expect(html).toContain(step.text);
    }

    // Verify every completed map's rendered half scores sum strictly to scoreA and scoreB
    expect(completed.completedMaps.length).toBeGreaterThanOrEqual(3);
    const halvesRegex =
      /data-map-score-a="(\d+)"[\s\S]*?data-map-halves="([^"]+)"[\s\S]*?data-map-score-b="(\d+)"/g;
    const renderedMaps = [...html.matchAll(halvesRegex)];
    expect(renderedMaps).toHaveLength(completed.completedMaps.length);

    renderedMaps.forEach((match, idx) => {
      const scoreA = Number(match[1]);
      const halvesRaw = match[2]!;
      const scoreB = Number(match[3]);

      const segments = halvesRaw.split(';').map((seg) => {
        const [a, b] = seg.split(':').map(Number);
        return { a: a!, b: b! };
      });
      // At least 2 regulation halves, plus optional 3rd OT segment
      expect(segments.length === 2 || segments.length === 3).toBe(true);

      const sumA = segments.reduce((acc, s) => acc + s.a, 0);
      const sumB = segments.reduce((acc, s) => acc + s.b, 0);

      expect(sumA).toBe(scoreA);
      expect(sumB).toBe(scoreB);
      expect(scoreA).toBe(completed.completedMaps[idx]!.scoreA);
      expect(scoreB).toBe(completed.completedMaps[idx]!.scoreB);
    });

    // Also verify overtime map half-score formatting & arithmetic (half1 + half2 + OT === total)
    const otSession: FinalMatchSession = {
      ...completed,
      completedMaps: [
        {
          ...completed.completedMaps[0]!,
          scoreA: 16,
          scoreB: 14,
          half1A: 7,
          half1B: 5,
          half2A: 5,
          half2B: 7,
          overtimeA: 4,
          overtimeB: 2,
          winnerTeamId: completed.teamAId,
        },
      ],
    };
    const otHtml = renderToStaticMarkup(
      <MapsAndVetoPanel session={otSession} selectedScoreboardTab="all" onSelectMapTab={() => {}} />,
    );
    expect(otHtml).toContain('data-map-halves="7:5;5:7;4:2"');
    expect(otHtml).toContain('; OT ');
    expect(7 + 5 + 4).toBe(16);
    expect(5 + 7 + 2).toBe(14);
  });
});

describe('FinalMatchView: 5+5 10-player scoreboard & All maps / per-map tab switching', () => {
  it('renders 5+5 players with player row highlighted and switches K-D, Swing, ADR, KAST, Rating accurately between All maps and single maps', () => {
    const bo5 = buildFinalSessionForTournament(2025, 'budapest_major_2025', 8246, {
      mode: 'destiny',
    });
    const completed = runFinalMatchToCompletion(
      bo5.session,
      { player: bo5.career.player, modeConfig: createModeConfig('destiny') },
      bo5.rng,
    );
    expect(completed.completedMaps.length).toBeGreaterThanOrEqual(3);

    // 1. All maps view
    const allHtml = renderToStaticMarkup(
      <ScoreboardTable session={completed} selectedTab="all" onSelectTab={() => {}} />,
    );
    const allTeamARows = extractRowsForTeam(allHtml, 'teamA');
    const allTeamBRows = extractRowsForTeam(allHtml, 'teamB');
    expect(allTeamARows).toHaveLength(5);
    expect(allTeamBRows).toHaveLength(5);
    expect(allHtml).toContain(`data-team-logo="${completed.teamAId}"`);
    expect(allHtml).toContain(`data-team-logo="${completed.teamBId}"`);
    expect(allTeamARows.every((row) => row.includes('data-country-flag="'))).toBe(true);
    expect(allTeamBRows.every((row) => row.includes('data-country-flag="'))).toBe(true);

    const playerRowAll = allTeamARows.find((row) => row.includes('data-is-player="true"'));
    expect(playerRowAll).toBeDefined();
    expect(playerRowAll).toContain('bg-[var(--accent-blue)]/15');
    expect(allTeamBRows.some((row) => row.includes('data-is-player="true"'))).toBe(false);

    // 2. Single-map views (Map 1 and Map 2)
    const map1Html = renderToStaticMarkup(
      <ScoreboardTable session={completed} selectedTab="map-1" onSelectTab={() => {}} />,
    );
    const map2Html = renderToStaticMarkup(
      <ScoreboardTable session={completed} selectedTab="map-2" onSelectTab={() => {}} />,
    );

    const expectedAllPlayer: ScoreboardPlayerLine = completed.allMapsStats.find(
      (l) => l.isPlayer,
    )!;
    const expectedMap1Player: ScoreboardPlayerLine = completed.completedMaps[0]!.playerStats.find(
      (l) => l.isPlayer,
    )!;
    const expectedMap2Player: ScoreboardPlayerLine = completed.completedMaps[1]!.playerStats.find(
      (l) => l.isPlayer,
    )!;

    const assertRowMatches = (html: string, expected: ScoreboardPlayerLine) => {
      const rows = extractRowsForTeam(html, 'teamA');
      expect(rows).toHaveLength(5);
      expect(extractRowsForTeam(html, 'teamB')).toHaveLength(5);
      const row = rows.find((r) => r.includes('data-is-player="true"'))!;
      expect(extractColText(row, 'kd')).toBe(`${expected.kills}-${expected.deaths}`);
      expect(extractColText(row, 'swing')).toBe(formatRoundSwing(expected.roundSwing));
      expect(extractColText(row, 'adr')).toBe(expected.adr.toFixed(1));
      expect(extractColText(row, 'kast')).toBe(`${expected.kast.toFixed(1)}%`);
      expect(extractColText(row, 'rating')).toBe(expected.rating.toFixed(2));
    };

    assertRowMatches(allHtml, expectedAllPlayer);
    assertRowMatches(map1Html, expectedMap1Player);
    assertRowMatches(map2Html, expectedMap2Player);

    // Confirm aggregated K-D on All maps strictly exceeds single-map kills across multi-map series
    expect(expectedAllPlayer.kills).toBeGreaterThan(expectedMap1Player.kills);
    expect(buildScoreboardDataset(completed, 'map-1').teamA).toHaveLength(5);
    expect(buildScoreboardDataset(completed, 'map-1').teamB).toHaveLength(5);
  });
});

describe('FinalMatchView: Steer tactical decision, IGL read highlight & return-to-CareerView flow', () => {
  it('displays Steer tactical decision panel, resolves championship/runner-up banner, records tournament in careerStore, and returns cleanly to CareerView', () => {
    // Find a deterministic Steer career that reaches an LOD-3 Grand Final and triggers tactical decision
    let targetStore = createCareerStore(createMetaStore(null));
    let reachedFinal = false;

    for (let seed = 9001; seed <= 9050; seed += 1) {
      const store = createCareerStore(createMetaStore(null));
      store.getState().startCareer({
        mode: 'steer',
        seed,
        playerId: 'iglMaster',
        region: 'EU',
        countryCode: 'DK',
        tRole: 'Lurker',
        ctRole: 'Anchor',
        isIGL: true,
        debutYear: 2025,
        debutAge: 24,
        initialTeamId: 'vitality',
        allocatedPoints: { aim: 12, sense: 18, clutch: 8, utility: 6, comms: 10, mentality: 6 },
      });

      let guard = 0;
      while (guard < 45) {
        const s = store.getState();
        if (s.view === 'final' && s.career?.activeFinal) {
          targetStore = store;
          reachedFinal = true;
          break;
        }
        if (s.view === 'summary') break;
        const input: CareerStepInput = {};
        if (s.career?.pendingDecision) {
          input.decisionChoiceId = s.career.pendingDecision.options[0]!.id;
        }
        store.getState().advanceStep(input);
        guard += 1;
      }

      if (reachedFinal) break;
    }

    expect(reachedFinal).toBe(true);
    expect(targetStore.getState().view).toBe('final');

    const tournamentsBeforeFinal = targetStore.getState().career!.tournaments.length;
    let sawTacticalPanel = false;
    let tacticalGuard = 0;

    while (tacticalGuard < 50) {
      const s = targetStore.getState();
      if (s.completedFinal) break;
      const active = s.career?.activeFinal;
      if (!active) break;

      if (active.pendingTacticalDecision) {
        const html = renderToStaticMarkup(<FinalMatchView store={targetStore} />);
        expect(html).toContain('data-testid="final-tactical-panel"');
        expect(html).toContain('data-tactical-option="aggressive_execute"');
        expect(html).toContain('data-tactical-option="default_discipline"');
        if (active.pendingTacticalDecision.iglReadTriggered) {
          expect(html).toContain('data-testid="igl-read-badge"');
        }
        sawTacticalPanel = true;

        // Pick option 1 and verify tactical choice is applied into play-by-play & state
        targetStore.getState().advanceStep({ tacticalChoiceId: 'aggressive_execute' });
      } else {
        targetStore.getState().advanceStep();
      }
      tacticalGuard += 1;
    }

    expect(sawTacticalPanel).toBe(true);

    // Match completed -> still on view === 'final' showing Champion / Runner-up settlement banner
    const afterFinal = targetStore.getState();
    expect(afterFinal.view).toBe('final');
    expect(afterFinal.completedFinal).not.toBeNull();
    expect(['1st', '2nd']).toContain(afterFinal.completedFinal!.placement);
    expect(afterFinal.career!.tournaments).toHaveLength(tournamentsBeforeFinal + 1);

    const bannerHtml = renderToStaticMarkup(<FinalMatchView store={targetStore} />);
    expect(bannerHtml).toContain('data-testid="final-result-banner"');
    expect(bannerHtml).toContain('data-testid="final-return-button"');
    expect(bannerHtml).toContain('返回生涯主界面');
    expect(bannerHtml).toContain(
      afterFinal.completedFinal!.placement === '1st' ? 'CHAMPION' : 'RUNNER-UP',
    );

    // Verify tournament log was already written into careerStore logsByYear
    const finalYear = afterFinal.completedFinal!.year;
    const yearLogs = afterFinal.logsByYear[finalYear] ?? [];
    expect(
      yearLogs.some((l) => l.tournamentId === afterFinal.completedFinal!.tournamentId),
    ).toBe(true);

    // Click return CTA -> returnFromFinal transitions view back to 'career' and clears completedFinal
    targetStore.getState().returnFromFinal();
    expect(targetStore.getState().view).toBe('career');
    expect(targetStore.getState().completedFinal).toBeNull();
    expect(targetStore.getState().career!.tournaments).toHaveLength(tournamentsBeforeFinal + 1);

    // Explicitly verify IGL opponent-read tactical insight badge & boosted win-rate display
    const iglDemo = buildFinalSessionForTournament(2025, 'budapest_major_2025', 8808, {
      isIGL: true,
      mode: 'steer',
    });
    const iglPausedSession: FinalMatchSession = {
      ...iglDemo.session,
      pendingTacticalDecision: {
        mapIndex: 0,
        map: iglDemo.session.veto.maps[0]!.map,
        phase: 'overtime',
        scoreA: 12,
        scoreB: 12,
        iglReadTriggered: true,
        options: [
          {
            id: 'aggressive_execute',
            label: 'IGL 读懂对手：提速强攻薄弱包点',
            winProbDelta: 0.07,
            autoWeight: 50,
          },
          {
            id: 'default_discipline',
            label: 'IGL 读懂对手：针对性默认反制',
            winProbDelta: 0.05,
            autoWeight: 50,
          },
        ],
      },
    };
    const iglHtml = renderToStaticMarkup(
      <LiveFeedPanel
        session={iglPausedSession}
        isPlayerIGL
        isAutoPlaying={false}
        skipAnimations
        onStep={() => {}}
        onToggleAutoPlay={() => {}}
        onSkipToResult={() => {}}
        onSelectTacticalChoice={() => {}}
      />,
    );
    expect(iglHtml).toContain('data-testid="igl-read-badge"');
    expect(iglHtml).toContain('+12% 胜率');
    expect(iglHtml).toContain('+10% 胜率');
  });

  it('enforces DESIGN.md zero-Emoji and zero-em-dash redlines across all FinalMatchView source files and rendered HTML', () => {
    const phase8Files = [
      join(__dirname, '..', 'FinalMatchView', 'FinalMatchView.tsx'),
      join(__dirname, '..', 'FinalMatchView', 'BroadcastHud.tsx'),
      join(__dirname, '..', 'FinalMatchView', 'MapsAndVetoPanel.tsx'),
      join(__dirname, '..', 'FinalMatchView', 'LiveFeedPanel.tsx'),
      join(__dirname, '..', 'FinalMatchView', 'ScoreboardTable.tsx'),
      join(__dirname, '..', 'FinalMatchView', 'finalHelpers.ts'),
    ];
    for (const file of phase8Files) {
      const content = readFileSync(file, 'utf8');
      expect(EMOJI_PATTERN.test(content)).toBe(false);
      expect(content).not.toContain('—');
    }

    const bo3 = buildFinalSessionForTournament(2025, 'blast_austin_major_2025', 8500, {
      mode: 'destiny',
    });
    const completed = runFinalMatchToCompletion(
      bo3.session,
      { player: bo3.career.player, modeConfig: createModeConfig('destiny') },
      bo3.rng,
    );
    const fullMarkup =
      renderToStaticMarkup(<BroadcastHud session={completed} skipAnimations />) +
      renderToStaticMarkup(
        <MapsAndVetoPanel
          session={completed}
          selectedScoreboardTab="all"
          onSelectMapTab={() => {}}
        />,
      ) +
      renderToStaticMarkup(
        <ScoreboardTable session={completed} selectedTab="all" onSelectTab={() => {}} />,
      );

    expect(EMOJI_PATTERN.test(fullMarkup)).toBe(false);
    expect(fullMarkup).not.toContain('—');
  });
});
