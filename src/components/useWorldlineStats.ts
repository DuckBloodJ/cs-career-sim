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

    let unmounted = false;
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
        if (!unmounted) {
          setState({ status: 'online', data: json });
        }
      })
      .catch(() => {
        if (!unmounted) {
          setState({ status: 'offline', data: null });
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return state;
}
