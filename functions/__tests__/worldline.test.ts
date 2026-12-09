import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENTS,
  MAX_ACHIEVEMENTS_PER_RUN,
  WORLDLINE_ACHIEVEMENT_IDS,
  computeMaxWorldlineAchievementsPerRun,
  validateWorldlineAchievementIds,
} from '../../src/data';
import {
  acquireTurnstileToken,
  fetchWorldlineStats,
  isValidWorldlineResponse,
  startWorldlineSession,
  submitWorldlineRun,
} from '../../src/services/worldlineApi';
import { createCareerStore, createMetaStore } from '../../src/store';
import type { CareerStepInput } from '../../src/types';
import {
  type KVNamespaceLike,
  type KVPutOptions,
  NONCE_TTL_SECONDS,
  RATE_LIMIT_PER_HOUR,
  WORLDLINE_GET_CACHE_CONTROL,
  type WorldlineEnv,
  bytesToBase64Url,
} from '../_lib/security';
import { handleSessionStart, onRequestPost as startOnRequestPost } from '../api/session/start';
import {
  handleWorldlineGet,
  handleWorldlinePost,
  onRequestGet as worldlineOnRequestGet,
  onRequestPost as worldlineOnRequestPost,
} from '../api/worldline';

interface MemoryKvEntry {
  value: string;
  expiresAt: number | null;
  lastTtl?: number;
}

class MemoryKV implements KVNamespaceLike {
  readonly store = new Map<string, MemoryKvEntry>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async put(key: string, value: string, options?: KVPutOptions): Promise<void> {
    const ttl = options?.expirationTtl;
    const expiresAt = typeof ttl === 'number' ? Date.now() + ttl * 1000 : null;
    this.store.set(key, { value, expiresAt, lastTtl: ttl });
  }

  keys(): string[] {
    return [...this.store.keys()];
  }
}

const TEST_SECRET = 'unit-test-hmac-secret-at-least-32-bytes-long-2026';

function createDevEnv(kv: MemoryKV, overrides: Partial<WorldlineEnv> = {}): WorldlineEnv {
  return {
    WORLDLINE_KV: kv,
    HMAC_SECRET: TEST_SECRET,
    ALLOW_DEV_TURNSTILE_BYPASS: 'true',
    ...overrides,
  };
}

function makeStartRequest(body: Record<string, unknown> = {}, ip = '203.0.113.10'): Request {
  return new Request('https://cs-career-sim.pages.dev/api/session/start', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': ip,
    },
    body: JSON.stringify(body),
  });
}

function makePostWorldlineRequest(
  body: Record<string, unknown>,
  ip = '203.0.113.10',
): Request {
  return new Request('https://cs-career-sim.pages.dev/api/worldline', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': ip,
    },
    body: JSON.stringify(body),
  });
}

function makeGetWorldlineRequest(): Request {
  return new Request('https://cs-career-sim.pages.dev/api/worldline', { method: 'GET' });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Worldline backend: full E2E closed loop, Turnstile & cache headers', () => {
  it('issues HMAC session token, accepts >=20s submission with +1 counts, and serves GET with 60s edge cache header', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    // 1. POST /api/session/start via Pages Function entrypoint
    const startRes = await startOnRequestPost({ request: makeStartRequest(), env });
    expect(startRes.status).toBe(200);
    expect(startRes.headers.get('Cache-Control')).toBe('no-store');
    const { token } = (await startRes.json()) as { token: string };
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

    // 2. Advance virtual clock by exact 20,000ms threshold
    vi.advanceTimersByTime(20_000);

    // 3. Submit valid worldline achievements via Pages Function entrypoint
    const submitRes = await worldlineOnRequestPost({
      request: makePostWorldlineRequest({
        sessionToken: token,
        turnstileToken: '',
        achievementIds: ['fix_niko_cologne_2026', 'cncs_major_champion'],
      }),
      env,
    });
    expect(submitRes.status).toBe(200);
    expect(submitRes.headers.get('Cache-Control')).toBe('no-store');
    const postPayload = (await submitRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(postPayload.totalCareers).toBe(1);
    expect(postPayload.achievements.fix_niko_cologne_2026).toBe(1);
    expect(postPayload.achievements.cncs_major_champion).toBe(1);
    expect(postPayload.achievements.hltv_top1_crowned).toBe(0);

    // 4. GET /api/worldline verifies snapshot & exact 60s edge cache header
    const getRes = await worldlineOnRequestGet({ request: makeGetWorldlineRequest(), env });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('Cache-Control')).toBe(WORLDLINE_GET_CACHE_CONTROL);
    expect(getRes.headers.get('Cache-Control')).toBe('public, max-age=60, s-maxage=60');
    const getPayload = (await getRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(getPayload).toEqual(postPayload);
  });

  it('enforces Cloudflare Turnstile siteverify in production mode when dev bypass is unset', async () => {
    const kv = new MemoryKV();
    const prodEnv: WorldlineEnv = {
      WORLDLINE_KV: kv,
      HMAC_SECRET: TEST_SECRET,
      TURNSTILE_SECRET_KEY: 'prod-turnstile-secret',
    };

    const startRes = await handleSessionStart(makeStartRequest(), prodEnv);
    const { token } = (await startRes.json()) as { token: string };
    vi.advanceTimersByTime(25_000);

    // Missing turnstileToken -> 400
    const missingRes = await handleWorldlinePost(
      makePostWorldlineRequest({ sessionToken: token, achievementIds: ['hltv_top1_crowned'] }),
      prodEnv,
    );
    expect(missingRes.status).toBe(400);

    // Rejected by Cloudflare Turnstile siteverify -> 403
    const failFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ success: false }), { status: 200 }),
    );
    const rejectedRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        turnstileToken: 'bad-cf-token',
        achievementIds: ['hltv_top1_crowned'],
      }),
      prodEnv,
      { fetchImpl: failFetch },
    );
    expect(rejectedRes.status).toBe(403);
    expect(failFetch).toHaveBeenCalledTimes(1);

    // Valid Turnstile verification -> 200 (nonce was never burned by earlier failed step 1!)
    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );
    const okRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        turnstileToken: 'valid-cf-token',
        achievementIds: ['hltv_top1_crowned'],
      }),
      prodEnv,
      { fetchImpl: okFetch },
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { totalCareers: number; achievements: Record<string, number> };
    expect(okJson.totalCareers).toBe(1);
    expect(okJson.achievements.hltv_top1_crowned).toBe(1);
  });
});

describe('Worldline backend: anti-tamper HMAC & >=20s duration guard', () => {
  it('rejects tampered payload, tampered signature, and malformed session tokens with 401', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    const startRes = await handleSessionStart(makeStartRequest(), env);
    const { token } = (await startRes.json()) as { token: string };
    const [payloadB64, sigB64] = token.split('.') as [string, string];

    vi.advanceTimersByTime(30_000);

    // 1. Tamper payload (forge older startTime to cheat duration)
    const forgedPayload = bytesToBase64Url(
      new TextEncoder().encode(
        JSON.stringify({ nonce: '11111111-1111-4111-8111-111111111111', startTime: Date.now() - 99_999 }),
      ),
    );
    const forgedPayloadRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: `${forgedPayload}.${sigB64}`,
        achievementIds: ['cncs_major_champion'],
      }),
      env,
    );
    expect(forgedPayloadRes.status).toBe(401);

    // 2. Tamper HMAC signature (flip first character)
    const flippedFirst = sigB64[0] === 'A' ? 'B' : 'A';
    const tamperedSigRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: `${payloadB64}.${flippedFirst}${sigB64.slice(1)}`,
        achievementIds: ['cncs_major_champion'],
      }),
      env,
    );
    expect(tamperedSigRes.status).toBe(401);

    // 3. Missing / malformed token
    const malformedRes = await handleWorldlinePost(
      makePostWorldlineRequest({ sessionToken: 'not-a-valid-token', achievementIds: [] }),
      env,
    );
    expect(malformedRes.status).toBe(401);

    // Zero KV mutations
    expect(kv.keys()).toEqual([]);
  });

  it('rejects submissions under 20s (19.9s) and expired sessions (>23h) without polluting KV', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    const startRes = await handleSessionStart(makeStartRequest(), env);
    const { token } = (await startRes.json()) as { token: string };

    // 19.9 seconds elapsed -> rejected with 400 RUN_TOO_SHORT
    vi.advanceTimersByTime(19_900);
    const tooEarlyRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        achievementIds: ['cncs_major_champion'],
      }),
      env,
    );
    expect(tooEarlyRes.status).toBe(400);
    expect(kv.keys()).toEqual([]);

    // Advance remaining 100ms to hit 20.0s -> same valid token succeeds (not burned prematurely)
    vi.advanceTimersByTime(100);
    const validRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        achievementIds: ['cncs_major_champion'],
      }),
      env,
    );
    expect(validRes.status).toBe(200);

    // Token older than 23h -> rejected with 401 SESSION_EXPIRED (expires before 24h nonce KV TTL)
    const oldStartRes = await handleSessionStart(makeStartRequest(), env);
    const { token: oldToken } = (await oldStartRes.json()) as { token: string };
    vi.advanceTimersByTime(23 * 60 * 60 * 1000 + 1);
    const expiredRes = await handleWorldlinePost(
      makePostWorldlineRequest({ sessionToken: oldToken, achievementIds: [] }),
      env,
    );
    expect(expiredRes.status).toBe(401);
  });
});

describe('Worldline backend: one-time nonce replay protection (409 Conflict)', () => {
  it('burns nonce with 24h TTL on first submission and immediately returns 409 on replay without incrementing counts', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    const startRes = await handleSessionStart(makeStartRequest(), env);
    const { token } = (await startRes.json()) as { token: string };
    vi.advanceTimersByTime(22_000);

    const firstRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        achievementIds: ['bench_twistzz_no_mountain'],
      }),
      env,
    );
    expect(firstRes.status).toBe(200);

    const nonceKeys = kv.keys().filter((k) => k.startsWith('nonce:'));
    expect(nonceKeys).toHaveLength(1);
    expect(kv.store.get(nonceKeys[0]!)?.lastTtl).toBe(NONCE_TTL_SECONDS);

    // Replay the exact same valid sessionToken -> 409 Conflict
    const replayRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token,
        achievementIds: ['bench_twistzz_no_mountain'],
      }),
      env,
    );
    expect(replayRes.status).toBe(409);

    // Counters remain strictly at 1
    const getRes = await handleWorldlineGet(env);
    const snapshot = (await getRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(snapshot.totalCareers).toBe(1);
    expect(snapshot.achievements.bench_twistzz_no_mountain).toBe(1);
  });
});

describe('Worldline backend: single-IP 45/hour soft rate limiting (429 & hourly recovery)', () => {
  it('allows 45 valid runs per hour per IP, blocks the 46th with 429, hides plaintext IP in KV, and recovers next hour', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);
    const hotIp = '198.51.100.42';

    // Issue 46 fresh tokens at t=0, advance 25s, submit all 46 within the same UTC hour
    const tokens: string[] = [];
    for (let i = 0; i < RATE_LIMIT_PER_HOUR + 1; i += 1) {
      const res = await handleSessionStart(makeStartRequest({}, hotIp), env);
      const { token } = (await res.json()) as { token: string };
      tokens.push(token);
    }

    vi.advanceTimersByTime(25_000);

    for (let i = 0; i < RATE_LIMIT_PER_HOUR; i += 1) {
      const res = await handleWorldlinePost(
        makePostWorldlineRequest(
          { sessionToken: tokens[i], achievementIds: ['active_legend_2027'] },
          hotIp,
        ),
        env,
      );
      expect(res.status).toBe(200);
    }

    // Plaintext IP must never be persisted as a KV key
    expect(kv.keys().some((key) => key.includes(hotIp))).toBe(false);
    expect(kv.keys().some((key) => key.startsWith('rate:'))).toBe(true);

    // 46th request from same IP in same hour -> 429 Too Many Requests
    const blockedRes = await handleWorldlinePost(
      makePostWorldlineRequest(
        { sessionToken: tokens[RATE_LIMIT_PER_HOUR], achievementIds: ['active_legend_2027'] },
        hotIp,
      ),
      env,
    );
    expect(blockedRes.status).toBe(429);
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThan(0);

    // Another IP in the same hour is unaffected
    const otherIp = '198.51.100.99';
    const otherStart = await handleSessionStart(makeStartRequest({}, otherIp), env);
    const { token: otherToken } = (await otherStart.json()) as { token: string };
    vi.advanceTimersByTime(20_000);
    const otherRes = await handleWorldlinePost(
      makePostWorldlineRequest({ sessionToken: otherToken, achievementIds: [] }, otherIp),
      env,
    );
    expect(otherRes.status).toBe(200);

    // Verify stats reflect exactly 45 + 1 = 46 careers (blocked 46th from hotIp did not increment)
    const beforeRecovery = (await (await handleWorldlineGet(env)).json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(beforeRecovery.totalCareers).toBe(RATE_LIMIT_PER_HOUR + 1);
    expect(beforeRecovery.achievements.active_legend_2027).toBe(RATE_LIMIT_PER_HOUR);

    // Advance into the next UTC hour window -> hotIp recovers automatically
    vi.advanceTimersByTime(60 * 60 * 1000);
    const nextHourStart = await handleSessionStart(makeStartRequest({}, hotIp), env);
    const { token: nextHourToken } = (await nextHourStart.json()) as { token: string };
    vi.advanceTimersByTime(20_000);
    const recoveredRes = await handleWorldlinePost(
      makePostWorldlineRequest(
        { sessionToken: nextHourToken, achievementIds: ['active_legend_2027'] },
        hotIp,
      ),
      env,
    );
    expect(recoveredRes.status).toBe(200);
    const afterRecovery = (await recoveredRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(afterRecovery.totalCareers).toBe(RATE_LIMIT_PER_HOUR + 2);
    expect(afterRecovery.achievements.active_legend_2027).toBe(RATE_LIMIT_PER_HOUR + 1);
  });
});

describe('Worldline backend: whitelist, exclusiveGroup & MAX_ACHIEVEMENTS_PER_RUN locking', () => {
  it('locks MAX_ACHIEVEMENTS_PER_RUN to the exact theoretical maximum (11) derived from achievements.json', () => {
    const derived = computeMaxWorldlineAchievementsPerRun(ACHIEVEMENTS);
    expect(WORLDLINE_ACHIEVEMENT_IDS).toHaveLength(12);
    expect(derived).toBe(11);
    expect(MAX_ACHIEVEMENTS_PER_RUN).toBe(11);
    expect(MAX_ACHIEVEMENTS_PER_RUN).toBe(derived);
  });

  it('filters unknown & local IDs, deduplicates duplicates, and rejects exclusiveGroup conflicts, count injections, and > MAX_ACHIEVEMENTS_PER_RUN', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    async function issueValidToken(): Promise<string> {
      const startRes = await handleSessionStart(makeStartRequest(), env);
      const { token } = (await startRes.json()) as { token: string };
      vi.advanceTimersByTime(20_000);
      return token;
    }

    // 1. Unknown forged ID + scope:'local' ID + duplicated valid worldline ID -> filtered & deduplicated to +1 only
    const token1 = await issueValidToken();
    const mixedRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token1,
        achievementIds: [
          'cncs_major_champion',
          'cncs_major_champion',
          'major_mvp_award', // scope: 'local'
          'forged_god_mode_999', // unknown ID
        ],
      }),
      env,
    );
    expect(mixedRes.status).toBe(200);
    const snap1 = (await mixedRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(snap1.totalCareers).toBe(1);
    expect(snap1.achievements.cncs_major_champion).toBe(1);
    expect(snap1.achievements.major_mvp_award).toBeUndefined();
    expect(snap1.achievements.forged_god_mode_999).toBeUndefined();
    expect(kv.store.has('stats:ach:major_mvp_award')).toBe(false);
    expect(kv.store.has('stats:ach:forged_god_mode_999')).toBe(false);

    // 2. Exclusive group conflict ('one_club_man' + 'global_mercenary' both in loyalty_group) -> 400, zero KV mutation
    const token2 = await issueValidToken();
    const conflictRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token2,
        achievementIds: ['one_club_man', 'global_mercenary'],
      }),
      env,
    );
    expect(conflictRes.status).toBe(400);
    const conflictJson = (await conflictRes.json()) as { error: string };
    expect(conflictJson.error).toBe('EXCLUSIVE_GROUP_CONFLICT');

    // 3. Reject non-array / client-supplied count map injection
    const token3 = await issueValidToken();
    const countInjectionRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token3,
        achievementIds: { cncs_major_champion: 9999 } as unknown as string[],
      }),
      env,
    );
    expect(countInjectionRes.status).toBe(400);

    // 4. Reject exceeding MAX_ACHIEVEMENTS_PER_RUN (both raw oversized payload & validated cap enforcement)
    const token4 = await issueValidToken();
    const oversizedRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token4,
        achievementIds: Array.from({ length: 65 }, () => 'cncs_major_champion'),
      }),
      env,
    );
    expect(oversizedRes.status).toBe(400);
    expect(((await oversizedRes.json()) as { error: string }).error).toBe('TOO_MANY_ACHIEVEMENTS');

    const maxLegalIds = WORLDLINE_ACHIEVEMENT_IDS.filter((id) => id !== 'one_club_man');
    expect(maxLegalIds).toHaveLength(MAX_ACHIEVEMENTS_PER_RUN);

    // Exceeding configured maxPerRun boundary -> rejected without KV writes
    expect(validateWorldlineAchievementIds(maxLegalIds, MAX_ACHIEVEMENTS_PER_RUN - 1)).toMatchObject({
      ok: false,
      code: 'TOO_MANY_ACHIEVEMENTS',
    });
    const token5 = await issueValidToken();
    const overCapRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token5,
        achievementIds: maxLegalIds,
      }),
      env,
      { maxAchievementsPerRun: MAX_ACHIEVEMENTS_PER_RUN - 1 },
    );
    expect(overCapRes.status).toBe(400);
    expect(((await overCapRes.json()) as { error: string }).error).toBe('TOO_MANY_ACHIEVEMENTS');

    // Confirm none of the rejected requests (tokens 2..5) polluted totalCareers or achievement counters
    const midSnap = (await (await handleWorldlineGet(env)).json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(midSnap.totalCareers).toBe(1);
    expect(midSnap.achievements.one_club_man).toBe(0);
    expect(midSnap.achievements.global_mercenary).toBe(0);

    // 5. Exactly MAX_ACHIEVEMENTS_PER_RUN (11) mutually-compatible worldline IDs -> accepted cleanly
    const token6 = await issueValidToken();
    const maxLegalRes = await handleWorldlinePost(
      makePostWorldlineRequest({
        sessionToken: token6,
        achievementIds: maxLegalIds,
      }),
      env,
    );
    expect(maxLegalRes.status).toBe(200);
    const finalSnap = (await maxLegalRes.json()) as {
      totalCareers: number;
      achievements: Record<string, number>;
    };
    expect(finalSnap.totalCareers).toBe(2);
    for (const id of maxLegalIds) {
      expect(finalSnap.achievements[id]).toBe(id === 'cncs_major_champion' ? 2 : 1);
    }
    expect(finalSnap.achievements.one_club_man).toBe(0);
  });
});

describe('Frontend worldlineApi: consent gating, offline graceful degradation & career loop', () => {
  it('makes zero network calls when consent is false and degrades cleanly on network throw, 500, and 429', async () => {
    const spyFetch = vi.fn<typeof fetch>();

    // Consent OFF -> never calls /api/session/start or /api/worldline
    const unconsentedToken = await startWorldlineSession({ consent: false, fetchImpl: spyFetch });
    expect(unconsentedToken).toBeNull();
    const unconsentedSubmit = await submitWorldlineRun({
      consent: false,
      sessionToken: 'abc.def',
      achievementIds: ['cncs_major_champion'],
      fetchImpl: spyFetch,
    });
    expect(unconsentedSubmit).toEqual({ status: 'skipped', reason: 'no_consent' });
    expect(spyFetch).not.toHaveBeenCalled();

    // Network error throw -> zero unhandled rejections
    const networkFailFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchWorldlineStats({ fetchImpl: networkFailFetch })).resolves.toEqual({
      ok: false,
    });
    await expect(
      startWorldlineSession({ consent: true, fetchImpl: networkFailFetch }),
    ).resolves.toBeNull();
    await expect(
      submitWorldlineRun({
        consent: true,
        sessionToken: 'valid.token',
        turnstileToken: '',
        achievementIds: ['cncs_major_champion'],
        fetchImpl: networkFailFetch,
      }),
    ).resolves.toEqual({ status: 'offline' });

    // 500 Internal Server Error -> clean offline degradation
    const server500Fetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('boom', { status: 500 }));
    await expect(fetchWorldlineStats({ fetchImpl: server500Fetch })).resolves.toEqual({
      ok: false,
      httpStatus: 500,
    });
    await expect(
      startWorldlineSession({ consent: true, fetchImpl: server500Fetch }),
    ).resolves.toBeNull();
    await expect(
      submitWorldlineRun({
        consent: true,
        sessionToken: 'valid.token',
        turnstileToken: '',
        achievementIds: ['cncs_major_champion'],
        fetchImpl: server500Fetch,
      }),
    ).resolves.toEqual({ status: 'offline', httpStatus: 500 });

    // 429 Too Many Requests -> clean offline degradation without blocking career summary
    const rate429Fetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ error: 'RATE_LIMIT_EXCEEDED' }), { status: 429 }));
    await expect(fetchWorldlineStats({ fetchImpl: rate429Fetch })).resolves.toEqual({
      ok: false,
      httpStatus: 429,
    });
    await expect(
      submitWorldlineRun({
        consent: true,
        sessionToken: 'valid.token',
        turnstileToken: '',
        achievementIds: ['cncs_major_champion'],
        fetchImpl: rate429Fetch,
      }),
    ).resolves.toEqual({ status: 'offline', httpStatus: 429 });
  });

  it('completes a full careerStore run seamlessly both offline and connected end-to-end with Pages Functions', async () => {
    const kv = new MemoryKV();
    const env = createDevEnv(kv);

    const localPagesFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const req = new Request(`https://cs-career-sim.pages.dev${url}`, init);
      if (url === '/api/session/start' && req.method === 'POST') {
        return handleSessionStart(req, env);
      }
      if (url === '/api/worldline' && req.method === 'GET') {
        return handleWorldlineGet(env);
      }
      if (url === '/api/worldline' && req.method === 'POST') {
        return handleWorldlinePost(req, env);
      }
      return new Response('Not found', { status: 404 });
    };

    const metaStore = createMetaStore(null);
    const careerStore = createCareerStore(metaStore);
    careerStore.getState().setConsentWorldlineUpload(true);

    careerStore.getState().startCareer({
      mode: 'destiny',
      seed: 202710,
      playerId: 'worldlinePro',
      region: 'APAC',
      countryCode: 'CN',
      tRole: 'AWPer',
      ctRole: 'AWPer',
      isIGL: false,
      debutYear: 2026,
      debutAge: 20,
      initialTeamId: 'vitality',
      allocatedPoints: { aim: 18, sense: 12, clutch: 10, utility: 6, comms: 7, mentality: 7 },
      talentIds: ['lan_stage_beast', 'iron_mental', 'polyglot_comms'],
    });

    // Silent token acquisition at launch
    const token = await startWorldlineSession({
      consent: careerStore.getState().consentWorldlineUpload,
      fetchImpl: localPagesFetch,
    });
    expect(token).toBeTruthy();
    careerStore.getState().setSessionToken(token);

    // Run career to completion while 25s elapse
    let guard = 0;
    while (careerStore.getState().view !== 'summary' && guard < 240) {
      const s = careerStore.getState();
      const stepInput: CareerStepInput = {};
      if (s.career?.pendingDecision) {
        stepInput.decisionChoiceId = s.career.pendingDecision.options[0]!.id;
      }
      if (s.career?.activeFinal?.pendingTacticalDecision) {
        stepInput.tacticalChoiceId = s.career.activeFinal.pendingTacticalDecision.options[0]!.id;
      }
      if (!careerStore.getState().advanceStep(stepInput)) break;
      guard += 1;
    }

    vi.advanceTimersByTime(25_000);
    const finished = careerStore.getState();
    expect(finished.view).toBe('summary');
    expect(finished.summary).not.toBeNull();

    // Submit unlocked worldline IDs through worldlineApi -> Pages Function -> KV
    const uploadRes = await submitWorldlineRun({
      consent: finished.consentWorldlineUpload,
      sessionToken: finished.sessionToken,
      turnstileToken: '',
      achievementIds: finished.summary!.unlockedWorldlineIds,
      fetchImpl: localPagesFetch,
    });
    expect(uploadRes.status).toBe('uploaded');
    if (uploadRes.status === 'uploaded') {
      expect(uploadRes.data.totalCareers).toBe(1);
      for (const id of finished.summary!.unlockedWorldlineIds) {
        expect(uploadRes.data.achievements[id]).toBe(1);
      }
    }

    // Subsequent GET returns the updated snapshot
    const fetched = await fetchWorldlineStats({ fetchImpl: localPagesFetch });
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.data.totalCareers).toBe(1);
    }
  });

  it('rejects malformed worldline responses with negative totals or non-numeric achievement counts', () => {
    expect(isValidWorldlineResponse({ totalCareers: 10, achievements: { cncs_major_champion: 2 } })).toBe(
      true,
    );
    expect(isValidWorldlineResponse({ totalCareers: -1, achievements: {} })).toBe(false);
    expect(
      isValidWorldlineResponse({
        totalCareers: 10,
        achievements: { cncs_major_champion: '2' },
      }),
    ).toBe(false);
    expect(
      isValidWorldlineResponse({
        totalCareers: 10,
        achievements: { cncs_major_champion: -3 },
      }),
    ).toBe(false);
  });

  it('cleans up failed Turnstile script tags so retries recover, sets inert on hidden host, and guards undefined render IDs', async () => {
    interface FakeEl {
      tagName: string;
      src: string;
      async: boolean;
      defer: boolean;
      attrs: Map<string, string>;
      style: Record<string, string>;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      removed: boolean;
      setAttribute: (name: string, value: string) => void;
      remove: () => void;
    }

    const headChildren: FakeEl[] = [];
    const bodyChildren: FakeEl[] = [];

    const makeEl = (tagName: string): FakeEl => {
      const el: FakeEl = {
        tagName,
        src: '',
        async: false,
        defer: false,
        attrs: new Map(),
        style: {},
        onload: null,
        onerror: null,
        removed: false,
        setAttribute(name: string, value: string) {
          this.attrs.set(name, value);
        },
        remove() {
          this.removed = true;
          const headIdx = headChildren.indexOf(this);
          if (headIdx >= 0) headChildren.splice(headIdx, 1);
          const bodyIdx = bodyChildren.indexOf(this);
          if (bodyIdx >= 0) bodyChildren.splice(bodyIdx, 1);
        },
      };
      return el;
    };

    const fakeWindow: { turnstile?: unknown } = {};
    const fakeDocument = {
      head: {
        appendChild: (el: FakeEl) => {
          headChildren.push(el);
          return el;
        },
      },
      body: {
        appendChild: (el: FakeEl) => {
          bodyChildren.push(el);
          return el;
        },
      },
      createElement: (tag: string) => makeEl(tag),
      querySelector: (selector: string) =>
        headChildren.find((el) => selector.includes(el.src) && el.src.length > 0) ?? null,
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);

    try {
      // 1. First attempt fails to load script -> resolves null AND removes dead script from head
      const firstPromise = acquireTurnstileToken('site-key-test', 5_000);
      expect(headChildren).toHaveLength(1);
      headChildren[0]!.onerror?.();
      await expect(firstPromise).resolves.toBeNull();
      expect(headChildren).toHaveLength(0);

      // 2. Second attempt creates fresh script, renders with inert + aria-hidden, and returns token
      let observedCallback: ((token: string) => void) | undefined;
      let observedContainer: FakeEl | null = null;
      const removeWidget = vi.fn();
      const executeWidget = vi.fn(() => {
        observedCallback?.('fresh-cf-turnstile-token');
      });
      const renderWidget = vi.fn(
        (container: FakeEl, opts: { callback?: (token: string) => void }) => {
          observedContainer = container;
          observedCallback = opts.callback;
          return 'widget-1';
        },
      );

      const secondPromise = acquireTurnstileToken('site-key-test', 5_000);
      expect(headChildren).toHaveLength(1);
      fakeWindow.turnstile = {
        render: renderWidget,
        execute: executeWidget,
        remove: removeWidget,
      };
      headChildren[0]!.onload?.();

      await expect(secondPromise).resolves.toBe('fresh-cf-turnstile-token');
      expect(observedContainer).not.toBeNull();
      expect((observedContainer as unknown as FakeEl).attrs.get('aria-hidden')).toBe('true');
      expect((observedContainer as unknown as FakeEl).attrs.get('inert')).toBe('');
      expect(executeWidget).toHaveBeenCalledWith('widget-1');
      expect(removeWidget).toHaveBeenCalledWith('widget-1');
      expect(bodyChildren).toHaveLength(0);

      // 3. Guard when turnstile.render returns undefined -> does not invoke execute, cleans container
      const executeGuard = vi.fn();
      fakeWindow.turnstile = {
        render: vi.fn(() => undefined),
        execute: executeGuard,
        remove: vi.fn(),
      };
      await expect(acquireTurnstileToken('site-key-test', 5_000)).resolves.toBeNull();
      expect(executeGuard).not.toHaveBeenCalled();
      expect(bodyChildren).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
