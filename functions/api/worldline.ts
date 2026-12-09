import {
  MAX_ACHIEVEMENTS_PER_RUN,
  validateWorldlineAchievementIds,
} from '../../src/data/worldlineAchievements';
import {
  MAX_SESSION_AGE_MS,
  MIN_CAREER_DURATION_MS,
  NONCE_TTL_SECONDS,
  type PagesContext,
  RATE_LIMIT_PER_HOUR,
  RATE_LIMIT_TTL_SECONDS,
  WORLDLINE_GET_CACHE_CONTROL,
  type WorldlineEnv,
  getClientIp,
  getUtcHourBucket,
  hashClientIp,
  jsonResponse,
  parseNonNegativeInt,
  readWorldlineSnapshot,
  statsAchievementKey,
  statsTotalKey,
  verifySessionToken,
  verifyTurnstileToken,
} from '../_lib/security';

export interface WorldlinePostOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxAchievementsPerRun?: number;
}

export async function handleWorldlineGet(env: WorldlineEnv): Promise<Response> {
  if (!env.WORLDLINE_KV) {
    return jsonResponse(
      { error: 'STORAGE_UNCONFIGURED', message: 'Worldline KV binding is unavailable.' },
      503,
    );
  }

  try {
    const snapshot = await readWorldlineSnapshot(env.WORLDLINE_KV);
    return jsonResponse(snapshot, 200, {
      'Cache-Control': WORLDLINE_GET_CACHE_CONTROL,
    });
  } catch {
    return jsonResponse(
      { error: 'STORAGE_UNAVAILABLE', message: 'Worldline statistics are temporarily offline.' },
      503,
    );
  }
}

/**
 * Handles POST /api/worldline enforcing the exact 7-step verification order in DATA_SCHEMA.md §3.3:
 * 1. Turnstile verification (required in prod; explicit dev bypass flag for local testing)
 * 2. Constant-time HMAC-SHA256 verification of `sessionToken`
 * 3. Minimum run duration check (`now - startTime >= 20_000ms` and `< MAX_SESSION_AGE_MS`)
 * 4. One-time nonce replay check & burn in KV (`nonce:<nonce>`, 24h TTL; 409 on replay)
 * 5. Hashed single-IP hourly soft rate limit (`rate:<ip_hash>:<hour>`, cap 45/h; 429 on excess)
 * 6. Deduplicate, whitelist (`scope === 'worldline'`), exclusiveGroup check, <= MAX_ACHIEVEMENTS_PER_RUN
 * 7. Increment `totalCareers` and each valid achievement ID by +1 in KV and return fresh snapshot
 */
export async function handleWorldlinePost(
  request: Request,
  env: WorldlineEnv,
  options: WorldlinePostOptions = {},
): Promise<Response> {
  const kv = env.WORLDLINE_KV;
  const secret = env.HMAC_SECRET?.trim();
  if (!kv || !secret) {
    return jsonResponse(
      { error: 'SERVICE_UNCONFIGURED', message: 'Worldline backend is not configured.' },
      503,
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse(
        { error: 'INVALID_PAYLOAD', message: 'Request body must be a JSON object.' },
        400,
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  const clientIp = getClientIp(request);

  // Step 1: Verify Cloudflare Turnstile token
  const turnstileCheck = await verifyTurnstileToken(
    body.turnstileToken,
    clientIp,
    env,
    options.fetchImpl ?? fetch,
  );
  if (!turnstileCheck.ok) {
    return jsonResponse(
      { error: turnstileCheck.code, message: turnstileCheck.message },
      turnstileCheck.status,
    );
  }

  // Step 2: Constant-time HMAC verification of sessionToken
  const rawSessionToken = body.sessionToken;
  if (typeof rawSessionToken !== 'string' || !rawSessionToken.trim()) {
    return jsonResponse(
      { error: 'INVALID_SESSION_TOKEN', message: 'Missing or invalid sessionToken.' },
      401,
    );
  }
  const payload = await verifySessionToken(rawSessionToken.trim(), secret);
  if (!payload) {
    return jsonResponse(
      { error: 'INVALID_SESSION_TOKEN', message: 'Session token signature verification failed.' },
      401,
    );
  }

  // Step 3: Enforce minimum career duration (>= 20s) and reject expired tokens (> 23h)
  const nowMs = (options.now ?? Date.now)();
  const elapsedMs = nowMs - payload.startTime;
  if (elapsedMs < MIN_CAREER_DURATION_MS) {
    return jsonResponse(
      {
        error: 'RUN_TOO_SHORT',
        message: 'Career session duration did not meet the minimum 20-second threshold.',
      },
      400,
    );
  }
  if (elapsedMs > MAX_SESSION_AGE_MS) {
    return jsonResponse(
      { error: 'SESSION_EXPIRED', message: 'Session token has expired.' },
      401,
    );
  }

  try {
    // Step 4: Nonce replay check & immediate burn in KV (24h TTL)
    const nonceKey = `nonce:${payload.nonce}`;
    const existingNonce = await kv.get(nonceKey);
    if (existingNonce !== null) {
      return jsonResponse(
        { error: 'NONCE_ALREADY_USED', message: 'This session token has already been submitted.' },
        409,
      );
    }
    await kv.put(nonceKey, '1', { expirationTtl: NONCE_TTL_SECONDS });

    // Step 5: Soft hourly rate limit per hashed IP (45/hour)
    const ipHash = await hashClientIp(clientIp, secret);
    const hourBucket = getUtcHourBucket(nowMs);
    const rateKey = `rate:${ipHash}:${hourBucket}`;
    const currentHourlyCount = parseNonNegativeInt(await kv.get(rateKey));
    if (currentHourlyCount >= RATE_LIMIT_PER_HOUR) {
      const nextHourMs = (hourBucket + 1) * 3_600_000;
      const retryAfterSec = Math.max(1, Math.ceil((nextHourMs - nowMs) / 1000));
      return jsonResponse(
        { error: 'RATE_LIMIT_EXCEEDED', message: 'Hourly submission limit reached for this IP.' },
        429,
        { 'Retry-After': String(retryAfterSec) },
      );
    }
    await kv.put(rateKey, String(currentHourlyCount + 1), {
      expirationTtl: RATE_LIMIT_TTL_SECONDS,
    });

    // Step 6: Validate & filter achievementIds (whitelist + exclusiveGroup + MAX_ACHIEVEMENTS_PER_RUN)
    const validation = validateWorldlineAchievementIds(
      body.achievementIds,
      options.maxAchievementsPerRun ?? MAX_ACHIEVEMENTS_PER_RUN,
    );
    if (!validation.ok) {
      return jsonResponse({ error: validation.code, message: validation.message }, 400);
    }

    // Step 7: Increment totalCareers and each validated worldline achievement by +1
    // shortcut: Cloudflare KV lacks native atomic INCR; acceptable for free-tier fan telemetry, upgrade to Durable Object if write concurrency grows.
    const snapshot = await readWorldlineSnapshot(kv);
    const nextTotal = snapshot.totalCareers + 1;
    const nextAchievements: Record<string, number> = { ...snapshot.achievements };

    const writes: Promise<void>[] = [kv.put(statsTotalKey(), String(nextTotal))];
    for (const achId of validation.ids) {
      const nextCount = (nextAchievements[achId] ?? 0) + 1;
      nextAchievements[achId] = nextCount;
      writes.push(kv.put(statsAchievementKey(achId), String(nextCount)));
    }
    await Promise.all(writes);

    return jsonResponse(
      {
        totalCareers: nextTotal,
        achievements: nextAchievements,
      },
      200,
    );
  } catch {
    return jsonResponse(
      { error: 'STORAGE_UNAVAILABLE', message: 'Worldline statistics are temporarily offline.' },
      503,
    );
  }
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return handleWorldlineGet(context.env);
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleWorldlinePost(context.request, context.env);
}
