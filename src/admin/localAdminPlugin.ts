import { readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import type {
  AchievementConfig,
  EraYearConfig,
  GameEventConfig,
  HistoricalEraEvent,
  NarrativeTemplatesData,
  RegionConfig,
  RolesData,
  TalentsData,
  TeamConfig,
} from '../types';
import {
  type AdminDatasetPayload,
  CT_ROLE_IDS,
  ERA_YEARS,
  T_ROLE_IDS,
  isAdminCategory,
  validateAchievementsData,
  validateEraYearData,
  validateEventsData,
  validateHistoricalEventsData,
  validateNarrativeData,
  validateTeamsData,
} from './adminSchema';

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const VALID_YEAR_SET = new Set<number>(ERA_YEARS);

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

async function writeFormattedJson(filePath: string, data: unknown): Promise<void> {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Uint8Array | string) => {
      if (settled) return;
      const bytes = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
      total += bytes.byteLength;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        rejectBody(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(bytes);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolveBody(new TextDecoder().decode(merged));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      rejectBody(err);
    });
  });
}

async function loadAllEras(dataDir: string): Promise<Record<string, EraYearConfig>> {
  const entries = await Promise.all(
    ERA_YEARS.map(async (year) => {
      const era = await readJsonFile<EraYearConfig>(join(dataDir, 'eras', `${year}.json`));
      return [String(year), era] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function loadFullDataset(dataDir: string): Promise<AdminDatasetPayload> {
  const [eras, teams, narrative, events, achievements, historicalEvents, regions, roles] =
    await Promise.all([
      loadAllEras(dataDir),
      readJsonFile<TeamConfig[]>(join(dataDir, 'teams.json')),
      readJsonFile<NarrativeTemplatesData>(join(dataDir, 'narrative.json')),
      readJsonFile<GameEventConfig[]>(join(dataDir, 'events.json')),
      readJsonFile<AchievementConfig[]>(join(dataDir, 'achievements.json')),
      readJsonFile<HistoricalEraEvent[]>(join(dataDir, 'historicalEvents.json')),
      readJsonFile<RegionConfig[]>(join(dataDir, 'regions.json')),
      readJsonFile<RolesData>(join(dataDir, 'roles.json')),
    ]);

  return {
    scheduleTeams: { eras, teams },
    memesAchievements: { narrative, events, achievements },
    historicalEvents: { historicalEvents },
    meta: {
      regions,
      tRoles: roles.tRoles.length > 0 ? roles.tRoles.map((r) => r.id as (typeof T_ROLE_IDS)[number]) : T_ROLE_IDS,
      ctRoles: roles.ctRoles.length > 0 ? roles.ctRoles.map((r) => r.id as (typeof CT_ROLE_IDS)[number]) : CT_ROLE_IDS,
      years: ERA_YEARS,
    },
  };
}

async function checkCrossCatalogIdConflicts(
  dataDir: string,
  overrides: {
    teams?: readonly TeamConfig[];
    events?: readonly GameEventConfig[];
    achievements?: readonly AchievementConfig[];
    historicalEvents?: readonly HistoricalEraEvent[];
  },
): Promise<string[]> {
  const [talentsData, teams, events, achievements, historicalEvents] = await Promise.all([
    readJsonFile<TalentsData>(join(dataDir, 'talents.json')),
    overrides.teams ? Promise.resolve(overrides.teams) : readJsonFile<TeamConfig[]>(join(dataDir, 'teams.json')),
    overrides.events ? Promise.resolve(overrides.events) : readJsonFile<GameEventConfig[]>(join(dataDir, 'events.json')),
    overrides.achievements
      ? Promise.resolve(overrides.achievements)
      : readJsonFile<AchievementConfig[]>(join(dataDir, 'achievements.json')),
    overrides.historicalEvents
      ? Promise.resolve(overrides.historicalEvents)
      : readJsonFile<HistoricalEraEvent[]>(join(dataDir, 'historicalEvents.json')),
  ]);

  const seen = new Map<string, string>();
  const errors: string[] = [];
  const register = (catalog: string, items: readonly { id: string }[]) => {
    for (const item of items) {
      const prev = seen.get(item.id);
      if (prev && prev !== catalog) {
        errors.push(`跨表 ID 冲突: "${item.id}" 同时存在于 ${prev} 与 ${catalog}`);
      } else {
        seen.set(item.id, catalog);
      }
    }
  };

  register('talents', talentsData.talents);
  register('teams', teams);
  register('events', events);
  register('achievements', achievements);
  register('historicalEvents', historicalEvents);
  return errors;
}

export function createAdminApiHandler(dataDir: string) {
  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: (err?: unknown) => void,
  ): Promise<void> => {
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0] ?? '';

    if (pathname !== '/api/admin/data' && !pathname.startsWith('/api/admin/data/')) {
      next();
      return;
    }

    const method = (req.method ?? 'GET').toUpperCase();

    try {
      if (pathname === '/api/admin/data') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, errors: ['仅支持 GET /api/admin/data'] });
          return;
        }
        const dataset = await loadFullDataset(dataDir);
        sendJson(res, 200, dataset);
        return;
      }

      const category = pathname.slice('/api/admin/data/'.length);
      if (!isAdminCategory(category)) {
        sendJson(res, 404, { ok: false, errors: [`未知的数据分类 "${category}"`] });
        return;
      }

      if (method !== 'PUT') {
        sendJson(res, 405, { ok: false, errors: ['仅支持 PUT /api/admin/data/:category'] });
        return;
      }

      let rawBody: string;
      try {
        rawBody = await readRequestBody(req);
      } catch (err) {
        if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { ok: false, errors: ['请求体超过 5MB 上限'] });
          return;
        }
        throw err;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { ok: false, errors: ['请求体不是合法 JSON'] });
        return;
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        sendJson(res, 400, { ok: false, errors: ['请求体必须为 JSON 对象'] });
        return;
      }

      const body = parsed as Record<string, unknown>;
      const errors: string[] = [];
      const writes: Array<{ relPath: string; data: unknown }> = [];

      if (category === 'schedule-teams') {
        const hasEras = body.eras !== undefined;
        const hasTeams = body.teams !== undefined;
        if (!hasEras && !hasTeams) {
          sendJson(res, 400, { ok: false, errors: ['请至少提供 eras 或 teams 字段'] });
          return;
        }

        const diskEras = await loadAllEras(dataDir);
        const diskTeams = await readJsonFile<TeamConfig[]>(join(dataDir, 'teams.json'));
        const nextEras: Record<string, EraYearConfig> = { ...diskEras };
        const eraKeysToWrite: number[] = [];

        if (hasEras) {
          if (typeof body.eras !== 'object' || body.eras === null || Array.isArray(body.eras)) {
            errors.push('eras 必须为按年份键控的对象');
          } else {
            for (const [yearKey, eraValue] of Object.entries(body.eras as Record<string, unknown>)) {
              if (!/^\d{4}$/.test(yearKey)) {
                errors.push(`非法年份键 "${yearKey}"`);
                continue;
              }
              const yearNum = Number(yearKey);
              if (!VALID_YEAR_SET.has(yearNum)) {
                errors.push(`年份 "${yearKey}" 超出 2014–2027 范围`);
                continue;
              }
              eraKeysToWrite.push(yearNum);
              nextEras[yearKey] = eraValue as EraYearConfig;
            }
          }
        }

        let effectiveTeams = diskTeams;
        if (hasTeams) {
          const diskHist = await readJsonFile<HistoricalEraEvent[]>(
            join(dataDir, 'historicalEvents.json'),
          );
          const teamCheck = validateTeamsData(body.teams, nextEras, diskHist);
          errors.push(...teamCheck.errors);
          if (teamCheck.ok) {
            effectiveTeams = body.teams as TeamConfig[];
            errors.push(...(await checkCrossCatalogIdConflicts(dataDir, { teams: effectiveTeams })));
          }
        }

        if (hasEras && errors.length === 0) {
          for (const yearNum of eraKeysToWrite) {
            const otherIds = new Set<string>();
            for (const [k, era] of Object.entries(nextEras)) {
              if (Number(k) === yearNum || !Array.isArray(era?.schedule)) continue;
              for (const item of era.schedule) {
                if (typeof item?.id === 'string') otherIds.add(item.id);
              }
            }
            const eraCheck = validateEraYearData(
              nextEras[String(yearNum)],
              yearNum,
              effectiveTeams,
              otherIds,
            );
            errors.push(...eraCheck.errors);
          }
        }

        if (errors.length === 0) {
          if (hasTeams) {
            writes.push({ relPath: 'teams.json', data: effectiveTeams });
          }
          for (const yearNum of eraKeysToWrite.sort((a, b) => a - b)) {
            writes.push({
              relPath: `eras/${yearNum}.json`,
              data: nextEras[String(yearNum)],
            });
          }
        }
      } else if (category === 'memes-achievements') {
        const hasNarrative = body.narrative !== undefined;
        const hasEvents = body.events !== undefined;
        const hasAchievements = body.achievements !== undefined;
        if (!hasNarrative && !hasEvents && !hasAchievements) {
          sendJson(res, 400, { ok: false, errors: ['请至少提供 narrative / events / achievements 之一'] });
          return;
        }

        if (hasNarrative) {
          const resNarrative = validateNarrativeData(body.narrative);
          errors.push(...resNarrative.errors);
        }

        if (hasEvents) {
          const regions = await readJsonFile<RegionConfig[]>(join(dataDir, 'regions.json'));
          const validCountries = new Set(regions.flatMap((r) => r.countries.map((c) => c.code)));
          const resEvents = validateEventsData(body.events, validCountries);
          errors.push(...resEvents.errors);
        }

        if (hasAchievements) {
          const resAch = validateAchievementsData(body.achievements);
          errors.push(...resAch.errors);
        }

        if (errors.length === 0 && (hasEvents || hasAchievements)) {
          errors.push(
            ...(await checkCrossCatalogIdConflicts(dataDir, {
              events: hasEvents ? (body.events as GameEventConfig[]) : undefined,
              achievements: hasAchievements ? (body.achievements as AchievementConfig[]) : undefined,
            })),
          );
        }

        if (errors.length === 0) {
          if (hasNarrative) writes.push({ relPath: 'narrative.json', data: body.narrative });
          if (hasEvents) writes.push({ relPath: 'events.json', data: body.events });
          if (hasAchievements) writes.push({ relPath: 'achievements.json', data: body.achievements });
        }
      } else if (category === 'historical-events') {
        const teams = await readJsonFile<TeamConfig[]>(join(dataDir, 'teams.json'));
        const validTeamIds = new Set(teams.map((t) => t.id));
        const resHist = validateHistoricalEventsData(body.historicalEvents, validTeamIds);
        errors.push(...resHist.errors);

        if (errors.length === 0) {
          const items = body.historicalEvents as HistoricalEraEvent[];
          errors.push(
            ...(await checkCrossCatalogIdConflicts(dataDir, { historicalEvents: items })),
          );
          if (errors.length === 0) {
            writes.push({ relPath: 'historicalEvents.json', data: items });
          }
        }
      }

      if (errors.length > 0) {
        sendJson(res, 400, { ok: false, errors });
        return;
      }

      for (const write of writes) {
        await writeFormattedJson(join(dataDir, write.relPath), write.data);
      }

      sendJson(res, 200, {
        ok: true,
        writtenFiles: writes.map((w) => w.relPath),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '服务器读写失败';
      sendJson(res, 500, { ok: false, errors: [message] });
    }
  };
}

export function localAdminPlugin(options?: { dataDir?: string }): Plugin {
  let resolvedDataDir = options?.dataDir;

  return {
    name: 'local-admin-data-plugin',
    apply: 'serve',
    configResolved(config) {
      if (!resolvedDataDir) {
        resolvedDataDir = resolve(config.root, 'src/data');
      }
    },
    configureServer(server) {
      const targetDir = resolvedDataDir ?? resolve(server.config.root, 'src/data');
      server.middlewares.use(createAdminApiHandler(targetDir));
    },
  };
}
