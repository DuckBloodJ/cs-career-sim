import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminCategory, AdminDatasetPayload } from '../../admin/adminSchema';
import type {
  AchievementConfig,
  EraYearConfig,
  GameEventConfig,
  HistoricalEraEvent,
  NarrativeTemplatesData,
  TeamConfig,
} from '../../types';
import { HistoricalEventsTab } from './HistoricalEventsTab';
import { MemesAchievementsTab } from './MemesAchievementsTab';
import { ScheduleTeamsTab } from './ScheduleTeamsTab';
import { BTN_SECONDARY_CLS, fetchAdminDataset, saveAdminCategory } from './adminApi';

export interface AdminViewProps {
  /** Optional preloaded dataset (used in deterministic SSR/unit tests). */
  initialData?: AdminDatasetPayload;
  /** Optional initial active tab (used in deterministic SSR/unit tests). */
  initialTab?: AdminCategory;
}

interface StatusBannerState {
  tone: 'success' | 'error';
  headline: string;
  details: string[];
}

const TABS: ReadonlyArray<{ id: AdminCategory; label: string }> = [
  { id: 'schedule-teams', label: '赛事与阵容库' },
  { id: 'memes-achievements', label: '烂梗与成就库' },
  { id: 'historical-events', label: '历史大事件库' },
];

export function AdminView({ initialData, initialTab = 'schedule-teams' }: AdminViewProps) {
  const [dataset, setDataset] = useState<AdminDatasetPayload | null>(initialData ?? null);
  const [loading, setLoading] = useState<boolean>(!initialData);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminCategory>(initialTab);
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [status, setStatus] = useState<StatusBannerState | null>(null);
  const tabRefs = useRef<Record<AdminCategory, HTMLButtonElement | null>>({
    'schedule-teams': null,
    'memes-achievements': null,
    'historical-events': null,
  });

  const reloadFromDisk = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const fresh = await fetchAdminDataset();
      setDataset(fresh);
      setDirtyKeys(new Set());
      setConfirmReload(false);
      setStatus(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '加载 src/data/ 失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialData) return;
    void reloadFromDisk();
  }, [initialData, reloadFromDisk]);

  // Warn before closing or navigating away with unsaved edits
  useEffect(() => {
    if (dirtyKeys.size === 0 || typeof window === 'undefined') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyKeys.size]);

  const markDirty = useCallback((key: string) => {
    setDirtyKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const clearDirty = useCallback((keys: readonly string[]) => {
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      for (const k of keys) next.delete(k);
      return next;
    });
  }, []);

  const handleUpdateEra = useCallback(
    (yearKey: string, nextEra: EraYearConfig) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              scheduleTeams: {
                ...prev.scheduleTeams,
                eras: { ...prev.scheduleTeams.eras, [yearKey]: nextEra },
              },
            }
          : prev,
      );
      markDirty(`era:${yearKey}`);
    },
    [markDirty],
  );

  const handleUpdateTeams = useCallback(
    (nextTeams: TeamConfig[]) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              scheduleTeams: { ...prev.scheduleTeams, teams: nextTeams },
            }
          : prev,
      );
      markDirty('teams');
    },
    [markDirty],
  );

  const handleUpdateNarrative = useCallback(
    (nextNarrative: NarrativeTemplatesData) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              memesAchievements: { ...prev.memesAchievements, narrative: nextNarrative },
            }
          : prev,
      );
      markDirty('narrative');
    },
    [markDirty],
  );

  const handleUpdateEvents = useCallback(
    (nextEvents: GameEventConfig[]) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              memesAchievements: { ...prev.memesAchievements, events: nextEvents },
            }
          : prev,
      );
      markDirty('events');
    },
    [markDirty],
  );

  const handleUpdateAchievements = useCallback(
    (nextAchievements: AchievementConfig[]) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              memesAchievements: { ...prev.memesAchievements, achievements: nextAchievements },
            }
          : prev,
      );
      markDirty('achievements');
    },
    [markDirty],
  );

  const handleUpdateHistoricalEvents = useCallback(
    (nextItems: HistoricalEraEvent[]) => {
      setDataset((prev) =>
        prev
          ? {
              ...prev,
              historicalEvents: { historicalEvents: nextItems },
            }
          : prev,
      );
      markDirty('historicalEvents');
    },
    [markDirty],
  );

  const runSave = useCallback(
    async (
      exec: () => Promise<{ ok: boolean; writtenFiles?: string[]; errors?: string[] }>,
      dirtyKeysToClear: readonly string[],
    ) => {
      setSaving(true);
      setStatus(null);
      try {
        const res = await exec();
        if (!res.ok) {
          setStatus({
            tone: 'error',
            headline: `结构校验未通过 (${res.errors?.length ?? 1} 项)，未写入磁盘`,
            details: res.errors ?? ['未知校验错误'],
          });
          return;
        }
        clearDirty(dirtyKeysToClear);
        const files = res.writtenFiles ?? [];
        const timeStr = new Intl.DateTimeFormat('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(new Date());
        setStatus({
          tone: 'success',
          headline: `校验通过并已格式化写回 (${timeStr})`,
          details: files.map((f) => `src/data/${f}`),
        });
      } catch (err) {
        setStatus({
          tone: 'error',
          headline: '写入请求异常',
          details: [err instanceof Error ? err.message : '网络或本地开发服务器错误'],
        });
      } finally {
        setSaving(false);
      }
    },
    [clearDirty],
  );

  const handleSaveEra = useCallback(
    (yearKey: string) => {
      if (!dataset) return;
      const era = dataset.scheduleTeams.eras[yearKey];
      if (!era) return;
      void runSave(
        () => saveAdminCategory('schedule-teams', { eras: { [yearKey]: era } }),
        [`era:${yearKey}`],
      );
    },
    [dataset, runSave],
  );

  const handleSaveTeams = useCallback(() => {
    if (!dataset) return;
    void runSave(
      () => saveAdminCategory('schedule-teams', { teams: dataset.scheduleTeams.teams }),
      ['teams'],
    );
  }, [dataset, runSave]);

  const handleSaveMemeFile = useCallback(
    (target: 'narrative' | 'events' | 'achievements') => {
      if (!dataset) return;
      if (target === 'narrative') {
        void runSave(
          () =>
            saveAdminCategory('memes-achievements', {
              narrative: dataset.memesAchievements.narrative,
            }),
          ['narrative'],
        );
      } else if (target === 'events') {
        void runSave(
          () =>
            saveAdminCategory('memes-achievements', {
              events: dataset.memesAchievements.events,
            }),
          ['events'],
        );
      } else {
        void runSave(
          () =>
            saveAdminCategory('memes-achievements', {
              achievements: dataset.memesAchievements.achievements,
            }),
          ['achievements'],
        );
      }
    },
    [dataset, runSave],
  );

  const handleSaveHistoricalEvents = useCallback(() => {
    if (!dataset) return;
    void runSave(
      () =>
        saveAdminCategory('historical-events', {
          historicalEvents: dataset.historicalEvents.historicalEvents,
        }),
      ['historicalEvents'],
    );
  }, [dataset, runSave]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx === -1) return;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowLeft') nextIdx = idx > 0 ? idx - 1 : TABS.length - 1;
    else if (event.key === 'ArrowRight') nextIdx = idx < TABS.length - 1 ? idx + 1 : 0;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      event.preventDefault();
      const target = TABS[nextIdx]!;
      setActiveTab(target.id);
      tabRefs.current[target.id]?.focus();
    }
  };

  const dirtyYears = new Set(
    [...dirtyKeys].filter((k) => k.startsWith('era:')).map((k) => k.slice(4)),
  );

  const getTabCount = (id: AdminCategory): string => {
    if (!dataset) return '-';
    if (id === 'schedule-teams') {
      return `${Object.keys(dataset.scheduleTeams.eras).length}年 / ${dataset.scheduleTeams.teams.length}队`;
    }
    if (id === 'memes-achievements') {
      return `${dataset.memesAchievements.events.length}梗 / ${dataset.memesAchievements.achievements.length}成就`;
    }
    return `${dataset.historicalEvents.historicalEvents.length}条`;
  };

  const isTabDirty = (id: AdminCategory): boolean => {
    if (id === 'schedule-teams') return dirtyYears.size > 0 || dirtyKeys.has('teams');
    if (id === 'memes-achievements') {
      return (
        dirtyKeys.has('narrative') || dirtyKeys.has('events') || dirtyKeys.has('achievements')
      );
    }
    return dirtyKeys.has('historicalEvents');
  };

  return (
    <div
      data-testid="local-admin-workbench"
      className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]"
    >
      <a
        href="#admin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:border focus:border-[var(--accent-blue)] focus:bg-[var(--bg-panel)] focus:px-3 focus:py-1.5 focus:text-[12px] focus:text-[var(--text-primary)]"
      >
        跳至后台主内容
      </a>

      {/* Top Dev Console Bar (44px, system.md locked) */}
      <header className="sticky top-0 z-30 flex h-11 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            translate="no"
            className="font-num inline-flex h-6 w-6 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wider text-[var(--text-primary)]"
          >
            CS
          </span>
          <h1 className="truncate text-[15px] font-semibold tracking-wide text-[var(--text-primary)] [text-wrap:balance]">
            本地数据工作台
          </h1>
          <span
            translate="no"
            className="font-num shrink-0 border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--accent-gold)]"
          >
            DEV ONLY
          </span>
          {dirtyKeys.size > 0 ? (
            <span className="font-num shrink-0 border border-[var(--accent-gold)]/70 bg-[var(--accent-gold)]/10 px-1.5 py-0.5 text-[11px] text-[var(--accent-gold)]">
              未保存 {dirtyKeys.size} 项
            </span>
          ) : null}
        </div>

        <nav aria-label="后台导航" className="flex shrink-0 items-center gap-1.5">
          {confirmReload ? (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={loading || saving}
                onClick={() => void reloadFromDisk()}
                className="inline-flex h-8 items-center border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-2.5 text-[12px] font-semibold text-[#12161b] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
              >
                确认放弃修改并重载
              </button>
              <button
                type="button"
                onClick={() => setConfirmReload(false)}
                className={BTN_SECONDARY_CLS}
              >
                取消
              </button>
            </span>
          ) : (
            <button
              type="button"
              disabled={loading || saving}
              onClick={() => {
                if (dirtyKeys.size > 0) setConfirmReload(true);
                else void reloadFromDisk();
              }}
              className={BTN_SECONDARY_CLS}
            >
              重新读取磁盘
            </button>
          )}
          <a
            href="/"
            className="inline-flex h-8 items-center border border-[var(--border-strong)] bg-[var(--bg-base)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-[color,border-color] duration-150 hover:border-[var(--accent-blue)] hover:text-[var(--text-primary)]"
          >
            返回模拟器
          </a>
        </nav>
      </header>

      <main
        id="admin-main-content"
        className="mx-auto max-w-[1440px] space-y-3 px-3 py-3 sm:px-4 sm:py-4"
      >
        {/* Primary 3-Tab Strip */}
        <div
          role="tablist"
          aria-label="数据分类标签"
          onKeyDown={handleTabKeyDown}
          className="flex flex-wrap border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
        >
          {TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`admin-tab-${tab.id}`}
                type="button"
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                aria-controls={`admin-panel-${tab.id}`}
                data-admin-tab={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex h-10 items-center gap-2 border-r border-[var(--border-subtle)] px-4 text-[13px] transition-[background-color,color] duration-150 focus-visible:relative focus-visible:z-10 ${
                  isSelected
                    ? 'border-b-2 border-b-[var(--accent-blue)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                    : 'border-b-2 border-b-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-num text-[11px] font-normal text-[var(--text-muted)]">
                  {getTabCount(tab.id)}
                </span>
                {isTabDirty(tab.id) ? (
                  <>
                    <span className="h-1.5 w-1.5 bg-[var(--accent-gold)]" aria-hidden="true" />
                    <span className="sr-only">存在未保存修改</span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Validation / Write-Back Status Banner */}
        {status ? (
          <div
            role={status.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            data-testid="admin-status-banner"
            className={`border p-3 text-[12px] ${
              status.tone === 'error'
                ? 'border-[var(--accent-red)] bg-[var(--accent-red)]/10 text-[var(--text-primary)]'
                : 'border-[var(--accent-green)] bg-[var(--accent-green)]/10 text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <p
                className={`font-semibold ${
                  status.tone === 'error' ? 'text-[#e07070]' : 'text-[var(--accent-green)]'
                }`}
              >
                {status.headline}
              </p>
              <button
                type="button"
                onClick={() => setStatus(null)}
                className="shrink-0 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                关闭
              </button>
            </div>
            {status.details.length > 0 ? (
              <ul className="font-num mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--text-secondary)]">
                {status.details.slice(0, 12).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
                {status.details.length > 12 ? (
                  <li>另有 {status.details.length - 12} 条错误未展开</li>
                ) : null}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Loading / Load Error / Active Tab Panel */}
        {loading ? (
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-12 text-center text-[13px] text-[var(--text-secondary)]">
            正在读取 src/data/ JSON 数据…
          </div>
        ) : loadError || !dataset ? (
          <div
            role="alert"
            className="border border-[var(--accent-red)] bg-[var(--bg-panel)] p-4 text-[13px]"
          >
            <p className="font-semibold text-[#e07070]">无法加载本地数据</p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {loadError ?? '未获取到有效数据，请确认以 npm run dev 启动 Vite 本地服务器。'}
            </p>
            <button
              type="button"
              onClick={() => void reloadFromDisk()}
              className={`${BTN_SECONDARY_CLS} mt-3`}
            >
              重试读取
            </button>
          </div>
        ) : (
          <section
            id={`admin-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`admin-tab-${activeTab}`}
          >
            {activeTab === 'schedule-teams' ? (
              <ScheduleTeamsTab
                eras={dataset.scheduleTeams.eras}
                teams={dataset.scheduleTeams.teams}
                dirtyYears={dirtyYears}
                teamsDirty={dirtyKeys.has('teams')}
                saving={saving}
                onUpdateEra={handleUpdateEra}
                onUpdateTeams={handleUpdateTeams}
                onSaveEra={handleSaveEra}
                onSaveTeams={handleSaveTeams}
              />
            ) : activeTab === 'memes-achievements' ? (
              <MemesAchievementsTab
                narrative={dataset.memesAchievements.narrative}
                events={dataset.memesAchievements.events}
                achievements={dataset.memesAchievements.achievements}
                narrativeDirty={dirtyKeys.has('narrative')}
                eventsDirty={dirtyKeys.has('events')}
                achievementsDirty={dirtyKeys.has('achievements')}
                saving={saving}
                onUpdateNarrative={handleUpdateNarrative}
                onUpdateEvents={handleUpdateEvents}
                onUpdateAchievements={handleUpdateAchievements}
                onSaveFile={handleSaveMemeFile}
              />
            ) : (
              <HistoricalEventsTab
                historicalEvents={dataset.historicalEvents.historicalEvents}
                teams={dataset.scheduleTeams.teams}
                saving={saving}
                onUpdateHistoricalEvents={handleUpdateHistoricalEvents}
                onSaveHistoricalEvents={handleSaveHistoricalEvents}
              />
            )}
          </section>
        )}
      </main>
    </div>
  );
}
