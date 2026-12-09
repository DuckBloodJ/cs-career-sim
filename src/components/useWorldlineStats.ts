import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type WorldlineStatsResponse,
  fetchWorldlineStats,
  startWorldlineSession,
  submitWorldlineRun,
} from '../services/worldlineApi';
import { useCareerStore } from '../store';
import type { CareerState } from '../types';

export type { WorldlineStatsResponse };

export type WorldlineLoadStatus = 'loading' | 'online' | 'offline';

export interface WorldlineStatsState {
  status: WorldlineLoadStatus;
  data: WorldlineStatsResponse | null;
}

export interface WorldlineStatsController extends WorldlineStatsState {
  applySnapshot: (data: WorldlineStatsResponse) => void;
}

function buildCareerRunKey(career: CareerState): string {
  return `${career.seed}_${career.player.debutYear}_${career.player.id}`;
}

export function useWorldlineStats(): WorldlineStatsController {
  const [state, setState] = useState<WorldlineStatsState>({
    status: 'loading',
    data: null,
  });

  useEffect(() => {
    let unmounted = false;
    const controller = new AbortController();

    fetchWorldlineStats({ signal: controller.signal }).then((result) => {
      if (unmounted) return;
      if (result.ok) {
        setState({ status: 'online', data: result.data });
      } else {
        setState({ status: 'offline', data: null });
      }
    });

    return () => {
      unmounted = true;
      controller.abort();
    };
  }, []);

  const applySnapshot = useCallback((data: WorldlineStatsResponse) => {
    setState({ status: 'online', data });
  }, []);

  return { ...state, applySnapshot };
}

/**
 * Silent worldline session lifecycle hook:
 * - On career start (when consented), requests a one-time HMAC session token via POST /api/session/start.
 * - On career completion (when consented and token exists), submits unlocked worldline IDs once via POST /api/worldline.
 * - Never blocks gameplay or surfaces errors when offline, unconsented, or rate-limited.
 */
export function useWorldlineSessionSync(
  onSnapshotUpdated: (data: WorldlineStatsResponse) => void,
): void {
  const view = useCareerStore((s) => s.view);
  const career = useCareerStore((s) => s.career);
  const summary = useCareerStore((s) => s.summary);
  const consentWorldlineUpload = useCareerStore((s) => s.consentWorldlineUpload);
  const sessionToken = useCareerStore((s) => s.sessionToken);
  const setSessionToken = useCareerStore((s) => s.setSessionToken);

  const isMountedRef = useRef(true);
  const startedRunKeyRef = useRef<string | null>(null);
  const submittedRunKeyRef = useRef<string | null>(null);
  const onSnapshotUpdatedRef = useRef(onSnapshotUpdated);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onSnapshotUpdatedRef.current = onSnapshotUpdated;
  }, [onSnapshotUpdated]);

  const runKey = career ? buildCareerRunKey(career) : null;
  const isActiveCareer = career?.status === 'active';

  // 1. Issue one-time HMAC token once per started career (strictly gated by consent)
  useEffect(() => {
    if (!runKey) {
      startedRunKeyRef.current = null;
      submittedRunKeyRef.current = null;
      return;
    }

    if (!isActiveCareer) return;
    if (startedRunKeyRef.current === runKey) return;
    startedRunKeyRef.current = runKey;

    if (!consentWorldlineUpload) {
      setSessionToken(null);
      return;
    }

    startWorldlineSession({ consent: true }).then((token) => {
      if (!isMountedRef.current || !token) return;
      const latest = useCareerStore.getState();
      if (
        latest.consentWorldlineUpload &&
        latest.career &&
        buildCareerRunKey(latest.career) === runKey
      ) {
        latest.setSessionToken(token);
      }
    });
  }, [runKey, isActiveCareer, consentWorldlineUpload, setSessionToken]);

  // 2. Submit anonymous worldline achievements once on career summary (strictly gated by consent & token)
  useEffect(() => {
    if (view !== 'summary' || !runKey || !summary) return;
    if (!consentWorldlineUpload || !sessionToken) return;
    if (submittedRunKeyRef.current === runKey) return;

    submittedRunKeyRef.current = runKey;
    const tokenToSubmit = sessionToken;
    setSessionToken(null);

    submitWorldlineRun({
      consent: true,
      sessionToken: tokenToSubmit,
      achievementIds: summary.unlockedWorldlineIds,
    }).then((result) => {
      if (!isMountedRef.current) return;
      if (result.status === 'uploaded') {
        onSnapshotUpdatedRef.current(result.data);
      }
    });
  }, [view, runKey, summary, consentWorldlineUpload, sessionToken, setSessionToken]);
}
