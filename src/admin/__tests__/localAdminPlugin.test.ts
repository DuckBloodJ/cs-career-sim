import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AdminDatasetPayload } from '../adminSchema';
import { createAdminApiHandler, localAdminPlugin } from '../localAdminPlugin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SOURCE_DATA_DIR = resolve(__dirname, '../../data');

interface MockResponseResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  json: () => unknown;
  nextCalled: boolean;
}

async function invokeHandler(
  handler: ReturnType<typeof createAdminApiHandler>,
  method: string,
  url: string,
  body?: unknown,
): Promise<MockResponseResult> {
  const req = new EventEmitter() as IncomingMessage;
  req.method = method;
  req.url = url;

  const headers: Record<string, string> = {};
  let responseBody = '';
  let statusCode = 200;
  let nextCalled = false;

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    },
    end(chunk?: string | Uint8Array) {
      if (chunk !== undefined) {
        responseBody += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      }
    },
  } as unknown as ServerResponse;

  const pending = handler(req, res, () => {
    nextCalled = true;
  });

  if (body !== undefined) {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    req.emit('data', new TextEncoder().encode(raw));
  }
  req.emit('end');

  await pending;

  return {
    statusCode,
    headers,
    body: responseBody,
    json: () => JSON.parse(responseBody) as unknown,
    nextCalled,
  };
}

describe('localAdminPlugin: Vite dev-only REST middleware & schema validation', () => {
  let tempDataDir = '';

  beforeEach(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), 'cs-sim-admin-test-'));
    await cp(SOURCE_DATA_DIR, tempDataDir, {
      recursive: true,
      filter: (src) => !src.includes('__tests__'),
    });
  });

  afterEach(async () => {
    if (tempDataDir) {
      await rm(tempDataDir, { recursive: true, force: true });
      tempDataDir = '';
    }
  });

  it('registers Vite plugin strictly with apply: "serve" so production builds strip it completely', () => {
    const plugin = localAdminPlugin({ dataDir: tempDataDir });
    expect(plugin.apply).toBe('serve');
    expect(typeof plugin.configureServer).toBe('function');
  });

  it('passes unrelated routes to next() and enforces HTTP method / allowlist guardrails', async () => {
    const handler = createAdminApiHandler(tempDataDir);

    const passthrough = await invokeHandler(handler, 'GET', '/api/worldline');
    expect(passthrough.nextCalled).toBe(true);

    const badMethod = await invokeHandler(handler, 'POST', '/api/admin/data');
    expect(badMethod.statusCode).toBe(405);

    const traversal = await invokeHandler(handler, 'PUT', '/api/admin/data/..%2Fteams', {});
    expect(traversal.statusCode).toBe(404);

    const badJson = await invokeHandler(handler, 'PUT', '/api/admin/data/historical-events', '{bad');
    expect(badJson.statusCode).toBe(400);
  });

  it('reads all 3 categories via GET /api/admin/data and writes formatted 2-space JSON on valid PUT', async () => {
    const handler = createAdminApiHandler(tempDataDir);
    const getRes = await invokeHandler(handler, 'GET', '/api/admin/data');
    expect(getRes.statusCode).toBe(200);
    expect(getRes.headers['cache-control']).toBe('no-store');

    const dataset = getRes.json() as AdminDatasetPayload;
    expect(Object.keys(dataset.scheduleTeams.eras)).toHaveLength(14);
    expect(dataset.scheduleTeams.teams.length).toBeGreaterThan(30);
    expect(dataset.memesAchievements.events.length).toBeGreaterThan(10);
    expect(dataset.memesAchievements.achievements.length).toBeGreaterThan(5);
    expect(Array.isArray(dataset.historicalEvents.historicalEvents)).toBe(true);

    // 1. Update 2026 era tournament format and write back
    const era2026 = structuredClone(dataset.scheduleTeams.eras['2026']!);
    era2026.schedule[0]!.format = 'swiss';

    const putEraRes = await invokeHandler(handler, 'PUT', '/api/admin/data/schedule-teams', {
      eras: { '2026': era2026 },
    });
    expect(putEraRes.statusCode).toBe(200);
    expect(putEraRes.json()).toEqual({ ok: true, writtenFiles: ['eras/2026.json'] });

    const written2026Raw = await readFile(join(tempDataDir, 'eras', '2026.json'), 'utf8');
    expect(written2026Raw.endsWith('\n')).toBe(true);
    expect(written2026Raw).toContain('  "year": 2026,');
    expect(written2026Raw).toContain('"format": "swiss"');

    // 2. Write a valid historical event (team_specific with Liquipedia sourceUrl)
    const putHistRes = await invokeHandler(handler, 'PUT', '/api/admin/data/historical-events', {
      historicalEvents: [
        {
          id: 'heroic_hunden_bug_2020',
          year: 2020,
          month: 8,
          period: 'late',
          scope: 'team_specific',
          targetTeamIds: ['heroic'],
          title: '2020 Heroic 教练 Bug 风波',
          involvedPrompt: 'ESIC 展开教练视角 Bug 调查，{team} 陷入舆论风暴。',
          involvedChoices: [
            {
              id: 'cooperate',
              label: '配合调查并公开声明',
              autoWeight: 60,
              resultText: '{id} 第一时间配合 ESIC 调查，保住个人职业声誉。',
              effects: { mentality: 1, aura: 2 },
            },
            {
              id: 'stay_silent',
              label: '保持沉默专注赛场',
              autoWeight: 40,
              resultText: '{id} 选择拒绝回应争议，用线上赛成绩回应质疑。',
              effects: { aim: 1, aura: -2 },
            },
          ],
          observerNewsText: '2020 年 8 月，ESIC 针对多支战队教练视角 Bug 展开大规模调查。',
          sourceUrl: 'https://liquipedia.net/counterstrike/Coaching_Bug_Scandal',
        },
      ],
    });
    expect(putHistRes.statusCode).toBe(200);
    expect(putHistRes.json()).toEqual({ ok: true, writtenFiles: ['historicalEvents.json'] });

    const histDiskRaw = await readFile(join(tempDataDir, 'historicalEvents.json'), 'utf8');
    expect(histDiskRaw).toContain('  {\n    "id": "heroic_hunden_bug_2020"');

    // 3. Update achievements.json with a valid local achievement
    const nextAchievements = [
      ...dataset.memesAchievements.achievements,
      {
        id: 'admin_test_custom_achievement',
        name: '本地后台校验通过',
        desc: '通过本地可视化后台新增的测试成就。',
        scope: 'local' as const,
      },
    ];
    const putAchRes = await invokeHandler(handler, 'PUT', '/api/admin/data/memes-achievements', {
      achievements: nextAchievements,
    });
    expect(putAchRes.statusCode).toBe(200);
    expect(putAchRes.json()).toEqual({ ok: true, writtenFiles: ['achievements.json'] });
  });

  it('rejects schema violations with HTTP 400 and never mutates disk files on failure', async () => {
    const handler = createAdminApiHandler(tempDataDir);
    const dataset = (await invokeHandler(handler, 'GET', '/api/admin/data')).json() as AdminDatasetPayload;
    const original2026 = await readFile(join(tempDataDir, 'eras', '2026.json'), 'utf8');
    const originalHist = await readFile(join(tempDataDir, 'historicalEvents.json'), 'utf8');

    // A. Era schedule out of chronological order + Emoji
    const badEra = structuredClone(dataset.scheduleTeams.eras['2026']!);
    badEra.schedule[0]!.month = 12;
    badEra.schedule[0]!.name = '非法赛事 🔥';
    const badEraRes = await invokeHandler(handler, 'PUT', '/api/admin/data/schedule-teams', {
      eras: { '2026': badEra },
    });
    expect(badEraRes.statusCode).toBe(400);
    const badEraJson = badEraRes.json() as { ok: boolean; errors: string[] };
    expect(badEraJson.ok).toBe(false);
    expect(badEraJson.errors.some((e) => e.includes('Emoji'))).toBe(true);
    expect(badEraJson.errors.some((e) => e.includes('递增排序'))).toBe(true);
    expect(await readFile(join(tempDataDir, 'eras', '2026.json'), 'utf8')).toBe(original2026);

    // B. Disallowed placeholder in narrative.json
    const badNarrative = structuredClone(dataset.memesAchievements.narrative);
    badNarrative.normalLoss = ['包含非法占位符 {unknown_var} 的文本'];
    const badNarRes = await invokeHandler(handler, 'PUT', '/api/admin/data/memes-achievements', {
      narrative: badNarrative,
    });
    expect(badNarRes.statusCode).toBe(400);
    expect((badNarRes.json() as { errors: string[] }).errors[0]).toContain('{unknown_var}');

    // C. Cross-catalog ID collision (reusing team ID "vitality" as historical event ID) + bad team_specific ID
    const badHistRes = await invokeHandler(handler, 'PUT', '/api/admin/data/historical-events', {
      historicalEvents: [
        {
          id: 'vitality',
          year: 2020,
          month: 5,
          period: 'mid',
          scope: 'team_specific',
          targetTeamIds: ['nonexistent_club'],
          title: '非法事件',
          involvedPrompt: 'prompt',
          involvedChoices: [
            { id: 'a', label: 'A', autoWeight: 50, resultText: 'resA', effects: {} },
            { id: 'b', label: 'B', autoWeight: 50, resultText: 'resB', effects: {} },
          ],
          observerNewsText: 'news',
          sourceUrl: '',
        },
      ],
    });
    expect(badHistRes.statusCode).toBe(400);
    const badHistBody = badHistRes.json() as { errors: string[] };
    expect(badHistBody.errors.some((e) => e.includes('未知战队 ID'))).toBe(true);
    expect(badHistBody.errors.some((e) => e.includes('sourceUrl'))).toBe(true);
    expect(await readFile(join(tempDataDir, 'historicalEvents.json'), 'utf8')).toBe(originalHist);

    // D. Invalid numeric trigger bounds in events.json
    const badEvents = structuredClone(dataset.memesAchievements.events);
    badEvents[0]!.trigger.minYear = 2026;
    badEvents[0]!.trigger.maxYear = 2020;
    badEvents[0]!.trigger.minRating = 1.5;
    badEvents[0]!.trigger.maxRating = 0.8;
    const badEventsRes = await invokeHandler(handler, 'PUT', '/api/admin/data/memes-achievements', {
      events: badEvents,
    });
    expect(badEventsRes.statusCode).toBe(400);
    const badEventsBody = badEventsRes.json() as { errors: string[] };
    expect(badEventsBody.errors.some((e) => e.includes('minYear 不能大于 maxYear'))).toBe(true);
    expect(badEventsBody.errors.some((e) => e.includes('minRating 不能大于 maxRating'))).toBe(true);

    // E. Disallowed placeholder in historicalEvents.json + dangling team deletion check
    const badHistPlaceholder = await invokeHandler(
      handler,
      'PUT',
      '/api/admin/data/historical-events',
      {
        historicalEvents: [
          {
            id: 'hist_placeholder_err',
            year: 2020,
            month: 8,
            period: 'late',
            scope: 'era_global',
            title: '非法占位符测试',
            involvedPrompt: '包含非法占位符 {not_allowed}',
            involvedChoices: [
              { id: 'a', label: 'A', autoWeight: 50, resultText: 'resA', effects: {} },
              { id: 'b', label: 'B', autoWeight: 50, resultText: 'resB', effects: {} },
            ],
            observerNewsText: 'news',
          },
        ],
      },
    );
    expect(badHistPlaceholder.statusCode).toBe(400);
    expect(
      (badHistPlaceholder.json() as { errors: string[] }).errors.some((e) =>
        e.includes('{not_allowed}'),
      ),
    ).toBe(true);

    // Save a valid team_specific historical event referencing a team unused in eras, then try deleting it
    const unusedTeam = structuredClone(dataset.scheduleTeams.teams[0]!);
    unusedTeam.id = 'temp_hist_club';
    unusedTeam.name = 'Temp Hist Club';
    unusedTeam.shortName = 'THC';
    const addTeamRes = await invokeHandler(handler, 'PUT', '/api/admin/data/schedule-teams', {
      teams: [...dataset.scheduleTeams.teams, unusedTeam],
    });
    expect(addTeamRes.statusCode).toBe(200);

    const addHistRes = await invokeHandler(handler, 'PUT', '/api/admin/data/historical-events', {
      historicalEvents: [
        {
          id: 'temp_hist_event_2020',
          year: 2020,
          month: 8,
          period: 'late',
          scope: 'team_specific',
          targetTeamIds: ['temp_hist_club'],
          title: '临时涉事事件',
          involvedPrompt: '{team} 触发临时事件。',
          involvedChoices: [
            { id: 'a', label: 'A', autoWeight: 50, resultText: '{id} 选择 A', effects: {} },
            { id: 'b', label: 'B', autoWeight: 50, resultText: '{id} 选择 B', effects: {} },
          ],
          observerNewsText: '旁观新闻。',
        },
      ],
    });
    expect(addHistRes.statusCode).toBe(200);

    const delReferencedTeamRes = await invokeHandler(
      handler,
      'PUT',
      '/api/admin/data/schedule-teams',
      {
        teams: dataset.scheduleTeams.teams,
      },
    );
    expect(delReferencedTeamRes.statusCode).toBe(400);
    expect(
      (delReferencedTeamRes.json() as { errors: string[] }).errors.some((e) =>
        e.includes('temp_hist_club'),
      ),
    ).toBe(true);
  });
});
