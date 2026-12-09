import { useEffect, useState } from 'react';

export interface WorldlineStatsResponse {
  totalCareers: number;
  achievements: Record<string, number>;
}

export type WorldlineLoadStatus = 'loading' | 'online' | 'offline';

export interface WorldlineStatsState {
  status: WorldlineLoadStatus;
  data: WorldlineStatsResponse | null;
}

function isValidWorldlineResponse(value: unknown): value is WorldlineStatsResponse {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.totalCareers !== 'number' || !Number.isFinite(obj.totalCareers)) return false;
  if (!obj.achievements || typeof obj.achievements !== 'object') return false;
  return true;
}

export function useWorldlineStats(): WorldlineStatsState {
  const [state, setState] = useState<WorldlineStatsState>({
    status: 'loading',
    data: null,
  });

  useEffect(() => {
    if (typeof fetch !== 'function') {
      setState({ status: 'offline', data: null });
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);

    fetch('/api/worldline', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: unknown = await res.json();
        if (!isValidWorldlineResponse(json)) {
          throw new Error('Invalid worldline payload');
        }
        setState({ status: 'online', data: json });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'offline', data: null });
        } else {
          setState((prev) => (prev.status === 'loading' ? { status: 'offline', data: null } : prev));
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return state;
}
