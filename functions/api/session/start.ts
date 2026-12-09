import {
  type PagesContext,
  type WorldlineEnv,
  getClientIp,
  isDevTurnstileBypassEnabled,
  jsonResponse,
  signSessionToken,
  verifyTurnstileToken,
} from '../../_lib/security';

export interface SessionStartOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  randomUUID?: () => string;
}

export async function handleSessionStart(
  request: Request,
  env: WorldlineEnv,
  options: SessionStartOptions = {},
): Promise<Response> {
  const secret = env.HMAC_SECRET?.trim();
  if (!secret) {
    return jsonResponse(
      { error: 'SESSION_UNCONFIGURED', message: 'Worldline session signing is not configured.' },
      503,
    );
  }

  let turnstileToken: string | undefined;
  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse(
        { error: 'INVALID_PAYLOAD', message: 'Request body must be a JSON object.' },
        400,
      );
    }
    const candidate = (parsed as Record<string, unknown>).turnstileToken;
    if (candidate !== undefined) {
      if (typeof candidate !== 'string') {
        return jsonResponse(
          { error: 'INVALID_TURNSTILE_TOKEN', message: 'turnstileToken must be a string.' },
          400,
        );
      }
      turnstileToken = candidate.trim() || undefined;
    }
  }

  // Optional Turnstile verification at session start when token is provided
  if (turnstileToken && !isDevTurnstileBypassEnabled(env)) {
    const check = await verifyTurnstileToken(
      turnstileToken,
      getClientIp(request),
      env,
      options.fetchImpl ?? fetch,
    );
    if (!check.ok) {
      return jsonResponse({ error: check.code, message: check.message }, check.status);
    }
  }

  const nowFn = options.now ?? Date.now;
  const uuidFn = options.randomUUID ?? (() => crypto.randomUUID());

  const token = await signSessionToken(
    {
      nonce: uuidFn(),
      startTime: nowFn(),
    },
    secret,
  );

  return jsonResponse({ token }, 200);
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleSessionStart(context.request, context.env);
}
