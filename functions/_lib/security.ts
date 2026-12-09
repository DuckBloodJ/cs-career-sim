import { WORLDLINE_ACHIEVEMENT_IDS } from '../../src/data/worldlineAchievements';

export interface KVPutOptions {
  expirationTtl?: number;
}

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: KVPutOptions): Promise<void>;
}

export interface WorldlineEnv {
  WORLDLINE_KV?: KVNamespaceLike;
  HMAC_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** Local-dev-only Turnstile bypass ("true" | "1"). Must remain unset in production. */
  ALLOW_DEV_TURNSTILE_BYPASS?: string;
}

export interface PagesContext<E = WorldlineEnv> {
  request: Request;
  env: E;
}

export interface SessionTokenPayload {
  nonce: string;
  startTime: number;
}

export interface WorldlineSnapshot {
  totalCareers: number;
  achievements: Record<string, number>;
}

export type TurnstileVerifyResult =
  | { ok: true; bypassed: boolean }
  | { ok: false; status: 400 | 403 | 503; code: string; message: string };

export const MIN_CAREER_DURATION_MS = 20_000;
export const NONCE_TTL_SECONDS = 86_400;
/** Tokens expire strictly before KV nonce TTL (24h) so evicted nonces can never be replayed. */
export const MAX_SESSION_AGE_MS = 23 * 60 * 60 * 1000;
export const RATE_LIMIT_PER_HOUR = 45;
export const RATE_LIMIT_TTL_SECONDS = 3_660;
export const WORLDLINE_GET_CACHE_CONTROL = 'public, max-age=60, s-maxage=60';
export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const NONCE_PATTERN = /^[A-Za-z0-9-]{16,128}$/;
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !BASE64URL_PATTERN.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function computeHmacSha256(message: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(message));
  return new Uint8Array(sig);
}

/**
 * Signs `{ nonce, startTime }` into `<base64url(payload)>.<hmac_sha256>` per DATA_SCHEMA.md §3.1.
 */
export async function signSessionToken(
  payload: SessionTokenPayload,
  secret: string,
): Promise<string> {
  const payloadB64 = bytesToBase64Url(TEXT_ENCODER.encode(JSON.stringify(payload)));
  const sigBytes = await computeHmacSha256(payloadB64, secret);
  return `${payloadB64}.${bytesToBase64Url(sigBytes)}`;
}

/**
 * Verifies a session token using constant-time HMAC-SHA256 comparison and strict payload schema checks.
 */
export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<SessionTokenPayload | null> {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const providedSig = base64UrlToBytes(sigB64);
  if (!providedSig || providedSig.length !== 32) return null;

  const expectedSig = await computeHmacSha256(payloadB64, secret);
  if (!timingSafeEqual(expectedSig, providedSig)) return null;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return null;

  try {
    const parsed: unknown = JSON.parse(TEXT_DECODER.decode(payloadBytes));
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.nonce !== 'string' || !NONCE_PATTERN.test(obj.nonce)) return null;
    if (typeof obj.startTime !== 'number' || !Number.isFinite(obj.startTime) || obj.startTime < 0) {
      return null;
    }
    return { nonce: obj.nonce, startTime: obj.startTime };
  } catch {
    return null;
  }
}

export function isDevTurnstileBypassEnabled(env: WorldlineEnv): boolean {
  return env.ALLOW_DEV_TURNSTILE_BYPASS === 'true' || env.ALLOW_DEV_TURNSTILE_BYPASS === '1';
}

export async function verifyTurnstileToken(
  token: unknown,
  clientIp: string,
  env: WorldlineEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileVerifyResult> {
  if (isDevTurnstileBypassEnabled(env)) {
    return { ok: true, bypassed: true };
  }

  const secretKey = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      ok: false,
      status: 503,
      code: 'TURNSTILE_UNCONFIGURED',
      message: 'Turnstile verification is not configured on this deployment.',
    };
  }

  if (typeof token !== 'string' || !token.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_TURNSTILE_TOKEN',
      message: 'Missing required Turnstile verification token.',
    };
  }

  const form = new URLSearchParams();
  form.set('secret', secretKey);
  form.set('response', token.trim());
  if (clientIp && clientIp !== 'unknown') {
    form.set('remoteip', clientIp);
  }

  try {
    const res = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 403,
        code: 'TURNSTILE_FAILED',
        message: 'Turnstile verification request failed.',
      };
    }
    const json = (await res.json()) as { success?: boolean } | null;
    if (!json || json.success !== true) {
      return {
        ok: false,
        status: 403,
        code: 'TURNSTILE_FAILED',
        message: 'Turnstile verification rejected.',
      };
    }
    return { ok: true, bypassed: false };
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'TURNSTILE_UNAVAILABLE',
      message: 'Turnstile verification service is temporarily unavailable.',
    };
  }
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;

  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;

  return 'unknown';
}

/**
 * One-way keyed SHA-256 hash of the client IP so plaintext IPs are never stored in KV.
 */
export async function hashClientIp(ip: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(`${secret}:${ip}`));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

export function getUtcHourBucket(nowMs: number): number {
  return Math.floor(nowMs / 3_600_000);
}

export function parseNonNegativeInt(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function statsTotalKey(): string {
  return 'stats:totalCareers';
}

export function statsAchievementKey(achievementId: string): string {
  return `stats:ach:${achievementId}`;
}

export async function readWorldlineSnapshot(kv: KVNamespaceLike): Promise<WorldlineSnapshot> {
  const [totalRaw, ...achRaws] = await Promise.all([
    kv.get(statsTotalKey()),
    ...WORLDLINE_ACHIEVEMENT_IDS.map((id) => kv.get(statsAchievementKey(id))),
  ]);

  const achievements: Record<string, number> = {};
  for (let i = 0; i < WORLDLINE_ACHIEVEMENT_IDS.length; i += 1) {
    achievements[WORLDLINE_ACHIEVEMENT_IDS[i]!] = parseNonNegativeInt(achRaws[i] ?? null);
  }

  return {
    totalCareers: parseNonNegativeInt(totalRaw),
    achievements,
  };
}
