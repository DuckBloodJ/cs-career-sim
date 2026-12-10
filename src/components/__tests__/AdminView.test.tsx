import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  type AdminDatasetPayload,
  CT_ROLE_IDS,
  ERA_YEARS,
  T_ROLE_IDS,
} from '../../admin/adminSchema';
import {
  ACHIEVEMENTS,
  ERAS,
  EVENTS,
  NARRATIVE_TEMPLATES,
  REGIONS,
  TEAMS,
} from '../../data';
import { EMOJI_PATTERN } from '../../engine';
import { AdminView } from '../AdminView';
import {
  nextUniqueId,
  parseEffectValue,
  splitCommaList,
  splitLineList,
} from '../AdminView/adminApi';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function buildFixtureDataset(withHistorical = false): AdminDatasetPayload {
  return {
    scheduleTeams: {
      eras: Object.fromEntries(ERAS.map((e) => [String(e.year), e])),
      teams: [...TEAMS],
    },
    memesAchievements: {
      narrative: NARRATIVE_TEMPLATES,
      events: [...EVENTS],
      achievements: [...ACHIEVEMENTS],
    },
    historicalEvents: {
      historicalEvents: withHistorical
        ? [
            {
              id: 'heroic_hunden_bug_2020',
              year: 2020,
              month: 8,
              period: 'late',
              scope: 'team_specific',
              targetTeamIds: ['heroic'],
              title: '2020 Heroic 教练 Bug 事件',
              involvedPrompt: '教练 Bug 调查发酵，{team} 面临信任危机。',
              involvedChoices: [
                {
                  id: 'cooperate',
                  label: '配合调查',
                  autoWeight: 60,
                  resultText: '{id} 主动配合核查。',
                  effects: { mentality: 2 },
                },
                {
                  id: 'focus_game',
                  label: '专注赛场',
                  autoWeight: 40,
                  resultText: '{id} 选择用成绩说话。',
                  effects: { aim: 1 },
                },
              ],
              observerNewsText: '2020 年夏，ESIC 针对多支战队教练视角 Bug 启动调查。',
              sourceUrl: 'https://liquipedia.net/counterstrike/Coaching_Bug_Scandal',
            },
          ]
        : [],
    },
    meta: {
      regions: [...REGIONS],
      tRoles: T_ROLE_IDS,
      ctRoles: CT_ROLE_IDS,
      years: ERA_YEARS,
    },
  };
}

describe('AdminView: local dev /admin data workbench UI and DESIGN.md compliance', () => {
  it('renders Tab 1 (schedule-teams) with 14 years, 7/7 map pool, tournament format selector, and save controls', () => {
    const html = renderToStaticMarkup(
      <AdminView initialData={buildFixtureDataset()} initialTab="schedule-teams" />,
    );

    expect(html).toContain('data-testid="local-admin-workbench"');
    expect(html).toContain('DEV ONLY');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('data-testid="admin-tab-schedule-teams"');
    expect(html).toContain('data-era-year="2014"');
    expect(html).toContain('data-era-year="2026"');
    expect(html).toContain('data-era-year="2027"');
    expect(html).toContain('7 / 7');
    expect(html).toContain('swiss');
    expect(html).toContain('gsl_groups');
    expect(html).toContain('保存 2026.json');
    expect(EMOJI_PATTERN.test(html)).toBe(false);
    expect(html).not.toContain('—');
  });

  it('renders Tab 2 (memes-achievements) with narrative buckets, placeholder guide, and sub-view switchers', () => {
    const html = renderToStaticMarkup(
      <AdminView initialData={buildFixtureDataset()} initialTab="memes-achievements" />,
    );

    expect(html).toContain('data-testid="admin-tab-memes-achievements"');
    expect(html).toContain('社区评论模板');
    expect(html).toContain('普通随机事件');
    expect(html).toContain('成就配置');
    expect(html).toContain('保存 narrative.json');
    expect(html).toContain('{rating}');
    expect(EMOJI_PATTERN.test(html)).toBe(false);
    expect(html).not.toContain('—');
  });

  it('renders Tab 3 (historical-events) cleanly for both empty array and dual-branch editing', () => {
    const emptyHtml = renderToStaticMarkup(
      <AdminView initialData={buildFixtureDataset(false)} initialTab="historical-events" />,
    );
    expect(emptyHtml).toContain('data-testid="admin-tab-historical-events"');
    expect(emptyHtml).toContain('历史大事件库当前为空');
    expect(emptyHtml).toContain('创建首条历史大事件');

    const populatedHtml = renderToStaticMarkup(
      <AdminView initialData={buildFixtureDataset(true)} initialTab="historical-events" />,
    );
    expect(populatedHtml).toContain('2020 Heroic 教练 Bug 事件');
    expect(populatedHtml).toContain('分支 A');
    expect(populatedHtml).toContain('分支 B');
    expect(populatedHtml).toContain('保存 historicalEvents.json');
    expect(populatedHtml).toContain('data-team-logo="heroic"');
    expect(EMOJI_PATTERN.test(populatedHtml)).toBe(false);
    expect(populatedHtml).not.toContain('—');
  });

  it('enforces DESIGN.md & system.md redlines (zero Emoji, zero em-dash, zero rounded pills, zero transition-all) in AdminView sources', () => {
    const adminDir = join(__dirname, '..', 'AdminView');
    const files = [
      'AdminView.tsx',
      'AdminPrimitives.tsx',
      'ScheduleTeamsTab.tsx',
      'MemesAchievementsTab.tsx',
      'HistoricalEventsTab.tsx',
      'adminApi.ts',
    ];
    for (const file of files) {
      const content = readFileSync(join(adminDir, file), 'utf8');
      expect(EMOJI_PATTERN.test(content), `Emoji found in ${file}`).toBe(false);
      expect(content.includes('—'), `Em-dash found in ${file}`).toBe(false);
      expect(content.includes('transition-all'), `transition-all found in ${file}`).toBe(false);
      expect(content).not.toMatch(/rounded-(md|lg|xl|full)/);
    }
  });

  it('generates collision-free IDs after deletion and parses list/effect values cleanly', () => {
    expect(nextUniqueId('hist_2020', ['hist_2020_2', 'hist_2020_3'])).toBe('hist_2020_4');
    expect(splitCommaList('Mirage, Inferno， Nuke, ')).toEqual(['Mirage', 'Inferno', 'Nuke']);
    expect(splitLineList('line 1\n\n line 2 \n')).toEqual(['line 1', 'line 2']);
    expect(parseEffectValue('1.05')).toBe(1.05);
    expect(parseEffectValue('-0.5')).toBe(-0.5);
    expect(parseEffectValue('true')).toBe(true);
    expect(parseEffectValue('false')).toBe(false);
    expect(parseEffectValue('custom_tag')).toBe('custom_tag');
  });

  it('surfaces out-of-sync finalist/winner options explicitly instead of masking stale state', () => {
    const dataset = buildFixtureDataset();
    const era2026 = structuredClone(dataset.scheduleTeams.eras['2026']!);
    era2026.schedule[0]!.realFinalists = ['removed_team_a', era2026.schedule[0]!.participants[0]!];
    era2026.schedule[0]!.realWinner = 'stale_winner';
    dataset.scheduleTeams.eras['2026'] = era2026;

    const html = renderToStaticMarkup(
      <AdminView initialData={dataset} initialTab="schedule-teams" />,
    );
    expect(html).toContain('removed_team_a (未参赛)');
    expect(html).toContain('stale_winner (非决赛队)');
  });
});
