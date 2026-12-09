import { MAX_ACHIEVEMENTS_PER_RUN, validateWorldlineAchievementIds } from '../data';

export interface WorldlineStatsResponse {
  totalCareers: number;
  achievements: Record<string, number>;
}

export type WorldlineFetchResult =
  | { ok: true; data: WorldlineStatsResponse }
  | { ok: false; httpStatus?: number };

export type WorldlineSubmitResult =
  | { status: 'uploaded'; data: WorldlineStatsResponse }
  | {
      status: 'skipped';
      reason: 'no_consent' | 'missing_session_token' | 'invalid_achievements';
    }
  | { status: 'offline'; httpStatus?: number };

interface TurnstileWidgetApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      execution?: 'render' | 'execute';
      appearance?: 'always' | 'execute' | 'interaction-only';
      callback?: (token: string) => void;
      'error-callback'?: () => void;
      'expired-callback'?: () => void;
      'timeout-callback'?: () => void;
    },
  ): string | undefined;
  execute(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileWidgetApi;
  }
}

const DEFAULT_TIMEOUT_MS = 3_500;
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<TurnstileWidgetApi | null> | null = null;

export function isValidWorldlineResponse(value: unknown): value is WorldlineStatsResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (
    typeof obj.totalCareers !== 'number' ||
    !Number.isFinite(obj.totalCareers) ||
    obj.totalCareers < 0
  ) {
    return false;
  }
  if (!obj.achievements || typeof obj.achievements !== 'object' || Array.isArray(obj.achievements)) {
    return false;
  }
  for (const count of Object.values(obj.achievements as Record<string, unknown>)) {
    if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
      return false;
    }
  }
  return true;
}

export function getConfiguredTurnstileSiteKey(): string | undefined {
  const env = (import.meta as { env?: Record<string, unknown> }).env;
  const raw = env?.VITE_TURNSTILE_SITE_KEY;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function createTimedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Fetches global worldline telemetry (`GET /api/worldline`).
 * Never throws: any network failure, non-2xx status, or invalid payload degrades cleanly to `{ ok: false }`.
 */
export async function fetchWorldlineStats(options?: {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<WorldlineFetchResult> {
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return { ok: false };

  const { signal, cleanup } = createTimedSignal(
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    options?.signal,
  );

  try {
    const res = await fetchFn('/api/worldline', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status };
    }
    const json: unknown = await res.json();
    if (!isValidWorldlineResponse(json)) {
      return { ok: false, httpStatus: res.status };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false };
  } finally {
    cleanup();
  }
}

/**
 * Silently requests a one-time HMAC session token at career launch (`POST /api/session/start`).
 * Strictly skips network calls when `consent` is false; degrades silently to `null` on any failure.
 */
export async function startWorldlineSession(options: {
  consent: boolean;
  turnstileToken?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<string | null> {
  if (!options.consent) return null;

  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;

  const { signal, cleanup } = createTimedSignal(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const payload = options.turnstileToken ? { turnstileToken: options.turnstileToken } : {};
    const res = await fetchFn('/api/session/start', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    if (!json || typeof json !== 'object') return null;
    const token = (json as Record<string, unknown>).token;
    return typeof token === 'string' && token.includes('.') ? token : null;
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

function loadTurnstileScript(timeoutMs: number): Promise<TurnstileWidgetApi | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<TurnstileWidgetApi | null>((resolve) => {
    let settled = false;
    let managedScript: HTMLScriptElement | null = null;

    const finish = (api: TurnstileWidgetApi | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!api) {
        // Remove failed/timed-out script tag so a later retry does not attach to a dead element.
        managedScript?.remove();
        turnstileScriptPromise = null;
      }
      resolve(api);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );

    if (existing) {
      managedScript = existing;
      existing.addEventListener('load', () => finish(window.turnstile ?? null), { once: true });
      existing.addEventListener('error', () => finish(null), { once: true });
      return;
    }

    const script = document.createElement('script');
    managedScript = script;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => finish(window.turnstile ?? null);
    script.onerror = () => finish(null);
    document.head?.appendChild(script);
  });

  return turnstileScriptPromise;
}

/**
 * Lazily loads and executes an invisible Cloudflare Turnstile widget when `VITE_TURNSTILE_SITE_KEY` is configured.
 * Resolves to `null` silently on static/offline environments without blocking gameplay.
 */
export async function acquireTurnstileToken(
  siteKey: string | undefined = getConfiguredTurnstileSiteKey(),
  timeoutMs = 5_000,
): Promise<string | null> {
  const key = siteKey?.trim();
  if (!key || typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return null;
  }

  const turnstile = await loadTurnstileScript(timeoutMs);
  if (!turnstile) return null;

  return new Promise<string | null>((resolve) => {
    const container = document.createElement('div');
    container.setAttribute('aria-hidden', 'true');
    container.setAttribute('inert', '');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '-9999px';
    container.style.width = '1px';
    container.style.height = '1px';
    container.style.overflow = 'hidden';
    document.body.appendChild(container);

    let widgetId: string | null = null;
    let settled = false;

    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (widgetId) {
        try {
          turnstile.remove(widgetId);
        } catch {
          // Ignore widget cleanup errors
        }
      }
      container.remove();
      resolve(token);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      const renderedId = turnstile.render(container, {
        sitekey: key,
        execution: 'execute',
        appearance: 'interaction-only',
        callback: (token) => finish(token || null),
        'error-callback': () => finish(null),
        'expired-callback': () => finish(null),
        'timeout-callback': () => finish(null),
      });
      if (!renderedId) {
        finish(null);
        return;
      }
      widgetId = renderedId;
      turnstile.execute(widgetId);
    } catch {
      finish(null);
    }
  });
}

/**
 * Submits a completed career's unlocked `worldline` achievement IDs anonymously (`POST /api/worldline`).
 * Strictly skips when consent is false or sessionToken is absent; sanitizes IDs against the shared whitelist
 * and `MAX_ACHIEVEMENTS_PER_RUN`; degrades silently to `{ status: 'offline' }` on any error/rate limit.
 */
export async function submitWorldlineRun(params: {
  consent: boolean;
  sessionToken: string | null;
  achievementIds: readonly string[];
  turnstileToken?: string | null;
  turnstileSiteKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<WorldlineSubmitResult> {
  if (!params.consent) {
    return { status: 'skipped', reason: 'no_consent' };
  }
  if (!params.sessionToken || !params.sessionToken.trim()) {
    return { status: 'skipped', reason: 'missing_session_token' };
  }

  const validation = validateWorldlineAchievementIds(
    params.achievementIds,
    MAX_ACHIEVEMENTS_PER_RUN,
  );
  if (!validation.ok) {
    return { status: 'skipped', reason: 'invalid_achievements' };
  }

  const fetchFn = params.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) {
    return { status: 'offline' };
  }

  let resolvedTurnstileToken: string;
  if (params.turnstileToken !== undefined) {
    resolvedTurnstileToken = params.turnstileToken ?? '';
  } else {
    const siteKey = params.turnstileSiteKey ?? getConfiguredTurnstileSiteKey();
    if (siteKey) {
      const acquired = await acquireTurnstileToken(siteKey);
      if (!acquired) {
        return { status: 'offline' };
      }
      resolvedTurnstileToken = acquired;
    } else {
      resolvedTurnstileToken = '';
    }
  }

  const { signal, cleanup } = createTimedSignal(params.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const res = await fetchFn('/api/worldline', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionToken: params.sessionToken.trim(),
        turnstileToken: resolvedTurnstileToken,
        achievementIds: validation.ids,
      }),
      signal,
    });
    if (!res.ok) {
      return { status: 'offline', httpStatus: res.status };
    }
    const json: unknown = await res.json();
    if (!isValidWorldlineResponse(json)) {
      return { status: 'offline', httpStatus: res.status };
    }
    return { status: 'uploaded', data: json };
  } catch {
    return { status: 'offline' };
  } finally {
    cleanup();
  }
}
