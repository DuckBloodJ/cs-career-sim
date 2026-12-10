import { useMemo, useState } from 'react';
import {
  COOLDOWN_POLICIES,
  CT_ROLE_IDS,
  EVENT_CATEGORIES,
  REGIONS_LIST,
  TEAM_TIERS,
  T_ROLE_IDS,
} from '../../admin/adminSchema';
import type {
  AchievementConfig,
  AchievementScope,
  CTRole,
  CooldownPolicy,
  EventCategory,
  EventChoice,
  GameEventConfig,
  NarrativeTemplatesData,
  Region,
  TRole,
  TeamTier,
} from '../../types';
import { ConfirmDeleteButton, EffectsEditor, TokenListInput } from './AdminPrimitives';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  COOLDOWN_POLICY_LABELS,
  EVENT_CATEGORY_LABELS,
  INPUT_CLS,
  LABEL_CLS,
  NARRATIVE_BUCKETS,
  SELECT_CLS,
  TEXTAREA_CLS,
  nextUniqueId,
} from './adminApi';

interface MemesAchievementsTabProps {
  narrative: NarrativeTemplatesData;
  events: GameEventConfig[];
  achievements: AchievementConfig[];
  narrativeDirty: boolean;
  eventsDirty: boolean;
  achievementsDirty: boolean;
  saving: boolean;
  onUpdateNarrative: (next: NarrativeTemplatesData) => void;
  onUpdateEvents: (next: GameEventConfig[]) => void;
  onUpdateAchievements: (next: AchievementConfig[]) => void;
  onSaveFile: (target: 'narrative' | 'events' | 'achievements') => void;
}

type SubView = 'narrative' | 'events' | 'achievements';

function toggleArrayItem<T>(arr: readonly T[] | undefined, value: T): T[] | undefined {
  const current = arr ?? [];
  const next = current.includes(value)
    ? current.filter((x) => x !== value)
    : [...current, value];
  return next.length > 0 ? next : undefined;
}

export function MemesAchievementsTab({
  narrative,
  events,
  achievements,
  narrativeDirty,
  eventsDirty,
  achievementsDirty,
  saving,
  onUpdateNarrative,
  onUpdateEvents,
  onUpdateAchievements,
  onSaveFile,
}: MemesAchievementsTabProps) {
  const [subView, setSubView] = useState<SubView>('narrative');

  // Narrative state
  const [selectedBucketId, setSelectedBucketId] = useState<string>(
    NARRATIVE_BUCKETS[0]?.id ?? 'matchReports.normal_win',
  );
  const [narrativeQuery, setNarrativeQuery] = useState('');

  // Events state
  const [eventQuery, setEventQuery] = useState('');
  const [eventCategoryFilter, setEventCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
  const [selectedEventIdx, setSelectedEventIdx] = useState<number | null>(
    events.length > 0 ? 0 : null,
  );

  // Achievements state
  const [achQuery, setAchQuery] = useState('');
  const [achScopeFilter, setAchScopeFilter] = useState<'ALL' | AchievementScope>('ALL');
  const [selectedAchIdx, setSelectedAchIdx] = useState<number | null>(
    achievements.length > 0 ? 0 : null,
  );

  const activeBucket =
    NARRATIVE_BUCKETS.find((b) => b.id === selectedBucketId) ?? NARRATIVE_BUCKETS[0]!;
  const bucketLines = activeBucket.read(narrative);

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return events
      .map((ev, idx) => ({ ev, idx }))
      .filter(({ ev }) => {
        if (eventCategoryFilter !== 'ALL' && ev.category !== eventCategoryFilter) return false;
        if (!q) return true;
        return (
          ev.id.toLowerCase().includes(q) ||
          ev.textTemplate.toLowerCase().includes(q) ||
          (ev.communityQuotes ?? []).some((line) => line.toLowerCase().includes(q))
        );
      });
  }, [events, eventCategoryFilter, eventQuery]);

  const activeEventIdx = useMemo(() => {
    if (events.length === 0) return -1;
    if (selectedEventIdx !== null && selectedEventIdx >= 0 && selectedEventIdx < events.length) {
      return selectedEventIdx;
    }
    return filteredEvents[0]?.idx ?? 0;
  }, [events, filteredEvents, selectedEventIdx]);

  const activeEvent = activeEventIdx >= 0 ? events[activeEventIdx] ?? null : null;

  const filteredAchievements = useMemo(() => {
    const q = achQuery.trim().toLowerCase();
    return achievements
      .map((ach, idx) => ({ ach, idx }))
      .filter(({ ach }) => {
        if (achScopeFilter !== 'ALL' && ach.scope !== achScopeFilter) return false;
        if (!q) return true;
        return (
          ach.id.toLowerCase().includes(q) ||
          ach.name.toLowerCase().includes(q) ||
          ach.desc.toLowerCase().includes(q)
        );
      });
  }, [achievements, achQuery, achScopeFilter]);

  const activeAchIdx = useMemo(() => {
    if (achievements.length === 0) return -1;
    if (selectedAchIdx !== null && selectedAchIdx >= 0 && selectedAchIdx < achievements.length) {
      return selectedAchIdx;
    }
    return filteredAchievements[0]?.idx ?? 0;
  }, [achievements, filteredAchievements, selectedAchIdx]);

  const activeAch = activeAchIdx >= 0 ? achievements[activeAchIdx] ?? null : null;

  const patchEventAt = (targetIdx: number, updater: (ev: GameEventConfig) => GameEventConfig) => {
    onUpdateEvents(events.map((ev, idx) => (idx === targetIdx ? updater(ev) : ev)));
  };

  const handleAddEvent = () => {
    const newId = nextUniqueId(
      'custom_meme',
      events.map((e) => e.id),
    );
    const created: GameEventConfig = {
      id: newId,
      category: 'esports_meme',
      source: 'core',
      cooldownPolicy: 'COOLDOWN_YEARS',
      cooldownYears: 3,
      trigger: { baseWeight: 8 },
      textTemplate: '{id} 在 {team} 赛后采访中抛出一句经典名言，迅速在社区刷屏。',
      effects: { aura: 2 },
      communityQuotes: ['{id} 这番发言直接预定年度整活榜。'],
    };
    const nextIdx = events.length;
    onUpdateEvents([...events, created]);
    setSelectedEventIdx(nextIdx);
  };

  const handleDeleteEvent = (targetIdx: number) => {
    const remaining = events.filter((_, idx) => idx !== targetIdx);
    onUpdateEvents(remaining);
    setSelectedEventIdx(remaining.length > 0 ? Math.min(targetIdx, remaining.length - 1) : null);
  };

  const patchAchAt = (targetIdx: number, updater: (a: AchievementConfig) => AchievementConfig) => {
    onUpdateAchievements(achievements.map((a, idx) => (idx === targetIdx ? updater(a) : a)));
  };

  const handleAddAchievement = () => {
    const newId = nextUniqueId(
      'custom_ach',
      achievements.map((a) => a.id),
    );
    const created: AchievementConfig = {
      id: newId,
      name: '新成就名称',
      desc: '达成特定生涯里程碑后解锁。',
      scope: 'local',
    };
    const nextIdx = achievements.length;
    onUpdateAchievements([...achievements, created]);
    setSelectedAchIdx(nextIdx);
  };

  const handleDeleteAchievement = (targetIdx: number) => {
    const remaining = achievements.filter((_, idx) => idx !== targetIdx);
    onUpdateAchievements(remaining);
    setSelectedAchIdx(remaining.length > 0 ? Math.min(targetIdx, remaining.length - 1) : null);
  };

  return (
    <div className="space-y-3" data-testid="admin-tab-memes-achievements">
      {/* Sub-mode Switcher + Filter & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5">
        <div
          role="group"
          aria-label="烂梗与成就子视图"
          className="inline-flex divide-x divide-[var(--border-subtle)] border border-[var(--border-strong)] bg-[var(--bg-base)]"
        >
          {(
            [
              { id: 'narrative', label: '社区评论模板', count: NARRATIVE_BUCKETS.length, dirty: narrativeDirty },
              { id: 'events', label: '普通随机事件', count: events.length, dirty: eventsDirty },
              { id: 'achievements', label: '成就配置', count: achievements.length, dirty: achievementsDirty },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={subView === item.id}
              data-subtab={item.id}
              onClick={() => setSubView(item.id)}
              className={`h-8 px-3 text-[12px] transition-[background-color,color] duration-150 focus-visible:relative focus-visible:z-10 ${
                subView === item.id
                  ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
              <span className="font-num ml-1 text-[11px]">({item.count})</span>
              {item.dirty ? (
                <span className="ml-1.5 inline-block h-1.5 w-1.5 bg-[var(--accent-gold)]" aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>

        {subView === 'narrative' ? (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              name="narrative_search"
              aria-label="搜索评论或战报模板"
              autoComplete="off"
              placeholder="搜索模板正文…"
              value={narrativeQuery}
              onChange={(e) => setNarrativeQuery(e.target.value)}
              className={`${INPUT_CLS} max-w-[240px]`}
            />
            <button
              type="button"
              onClick={() =>
                onUpdateNarrative(
                  activeBucket.write(narrative, [
                    ...bucketLines,
                    '{id} 在 {map} 打出 {rating}，引发社区热烈讨论。',
                  ]),
                )
              }
              className={BTN_SECONDARY_CLS}
            >
              + 新增模板
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveFile('narrative')}
              className={BTN_PRIMARY_CLS}
            >
              {saving ? '写入中…' : '保存 narrative.json'}
            </button>
          </div>
        ) : subView === 'events' ? (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              name="events_search"
              aria-label="搜索随机事件"
              autoComplete="off"
              placeholder="搜索 ID / 正文 / 评论…"
              value={eventQuery}
              onChange={(e) => setEventQuery(e.target.value)}
              className={`${INPUT_CLS} max-w-[220px]`}
            />
            <select
              name="events_category_filter"
              aria-label="按分类筛选事件"
              value={eventCategoryFilter}
              onChange={(e) => setEventCategoryFilter(e.target.value as 'ALL' | EventCategory)}
              className={`${SELECT_CLS} w-[132px]`}
            >
              <option value="ALL">全部分类</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {EVENT_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <button type="button" onClick={handleAddEvent} className={BTN_SECONDARY_CLS}>
              + 新增事件
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveFile('events')}
              className={BTN_PRIMARY_CLS}
            >
              {saving ? '写入中…' : '保存 events.json'}
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              name="ach_search"
              aria-label="搜索成就"
              autoComplete="off"
              placeholder="搜索成就 ID / 名称 / 描述…"
              value={achQuery}
              onChange={(e) => setAchQuery(e.target.value)}
              className={`${INPUT_CLS} max-w-[240px]`}
            />
            <select
              name="ach_scope_filter"
              aria-label="按作用域筛选成就"
              value={achScopeFilter}
              onChange={(e) => setAchScopeFilter(e.target.value as 'ALL' | AchievementScope)}
              className={`${SELECT_CLS} w-[124px]`}
            >
              <option value="ALL">全部作用域</option>
              <option value="worldline">WORLDLINE</option>
              <option value="local">LOCAL</option>
            </select>
            <button type="button" onClick={handleAddAchievement} className={BTN_SECONDARY_CLS}>
              + 新增成就
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveFile('achievements')}
              className={BTN_PRIMARY_CLS}
            >
              {saving ? '写入中…' : '保存 achievements.json'}
            </button>
          </div>
        )}
      </div>

      {/* Sub-view 1: Narrative & Community Quotes */}
      {subView === 'narrative' ? (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[290px_minmax(0,1fr)]">
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            {(['赛场战报', '社区热评', '生涯墓志铭'] as const).map((group) => (
              <div key={group} className="border-b border-[var(--border-subtle)] last:border-b-0">
                <div className="bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {group}
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {NARRATIVE_BUCKETS.filter((b) => b.group === group).map((bucket) => {
                    const lines = bucket.read(narrative);
                    const q = narrativeQuery.trim().toLowerCase();
                    const hitCount = q
                      ? lines.filter((line) => line.toLowerCase().includes(q)).length
                      : lines.length;
                    const isSelected = bucket.id === activeBucket.id;
                    return (
                      <button
                        key={bucket.id}
                        type="button"
                        onClick={() => setSelectedBucketId(bucket.id)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] transition-[background-color] duration-150 ${
                          isSelected
                            ? 'border-l-2 border-l-[var(--accent-blue)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/50 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="truncate">{bucket.label}</span>
                        <span className="font-num shrink-0 text-[11px] text-[var(--text-muted)]">
                          {q ? `${hitCount}/${lines.length}` : lines.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <section
            aria-label={`编辑 ${activeBucket.label}`}
            className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {activeBucket.label}
                </h3>
                <p translate="no" className="font-num text-[11px] text-[var(--text-muted)]">
                  可用占位符: {'{id}'} {'{team}'} {'{opp}'} {'{map}'} {'{teammate}'} {'{rating}'}
                </p>
              </div>
              <span className="font-num text-[12px] text-[var(--text-secondary)]">
                共 {bucketLines.length} 条
              </span>
            </div>

            <div className="space-y-2">
              {(() => {
                const q = narrativeQuery.trim().toLowerCase();
                const visible = bucketLines
                  .map((line, idx) => ({ line, idx }))
                  .filter(({ line }) => !q || line.toLowerCase().includes(q));
                if (visible.length === 0) {
                  return (
                    <p className="border border-[var(--border-subtle)] bg-[var(--bg-base)]/60 px-3 py-6 text-center text-[12px] text-[var(--text-secondary)]">
                      当前分组无匹配模板，请清空搜索词或点击“+ 新增模板”
                    </p>
                  );
                }
                return visible.map(({ line, idx }) => (
                  <div
                    key={`${activeBucket.id}_${idx}`}
                    className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-2 border border-[var(--border-subtle)] bg-[var(--bg-base)]/60 p-2"
                  >
                    <span className="font-num pt-1.5 text-center text-[11px] text-[var(--text-muted)]">
                      #{idx + 1}
                    </span>
                    <textarea
                      rows={2}
                      name={`tpl_${activeBucket.id}_${idx}`}
                      aria-label={`${activeBucket.label} 模板 #${idx + 1}`}
                      value={line}
                      onChange={(e) => {
                        const nextLines = [...bucketLines];
                        nextLines[idx] = e.target.value;
                        onUpdateNarrative(activeBucket.write(narrative, nextLines));
                      }}
                      className={TEXTAREA_CLS}
                    />
                    <ConfirmDeleteButton
                      key={`del_tpl_${activeBucket.id}_${idx}`}
                      compact
                      disabled={bucketLines.length <= 1}
                      onConfirm={() => {
                        const nextLines = bucketLines.filter((_, i) => i !== idx);
                        onUpdateNarrative(activeBucket.write(narrative, nextLines));
                      }}
                    />
                  </div>
                ));
              })()}
            </div>
          </section>
        </div>
      ) : null}

      {/* Sub-view 2: Random Events */}
      {subView === 'events' ? (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_520px]">
          <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-3 py-2 font-medium">ID / 文本预览</th>
                  <th className="px-2.5 py-2 font-medium">分类</th>
                  <th className="px-2.5 py-2 font-medium">冷却</th>
                  <th className="px-2.5 py-2 text-right font-medium">权重</th>
                  <th className="px-2.5 py-2 text-right font-medium">分支</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[var(--text-secondary)]">
                      无匹配随机事件
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map(({ ev, idx }) => {
                    const isSelected = activeEventIdx === idx;
                    return (
                      <tr
                        key={`ev_${idx}`}
                        className={`transition-[background-color] duration-150 ${
                          isSelected
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-elevated)]/50'
                        }`}
                      >
                        <td className="max-w-[280px] px-3 py-2">
                          <button
                            type="button"
                            aria-current={isSelected ? 'true' : undefined}
                            onClick={() => setSelectedEventIdx(idx)}
                            className="block w-full text-left"
                          >
                            <span
                              translate="no"
                              className="font-num block truncate font-semibold text-[var(--text-primary)]"
                            >
                              {ev.id}
                            </span>
                            <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                              {ev.textTemplate}
                            </span>
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                          {EVENT_CATEGORY_LABELS[ev.category]}
                        </td>
                        <td className="font-num whitespace-nowrap px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                          {ev.cooldownPolicy === 'COOLDOWN_YEARS'
                            ? `${ev.cooldownYears ?? 1}年`
                            : ev.cooldownPolicy === 'ONCE_PER_CAREER'
                              ? '单次'
                              : '可重复'}
                        </td>
                        <td className="font-num px-2.5 py-2 text-right text-[var(--text-primary)]">
                          {ev.trigger.baseWeight}
                        </td>
                        <td className="font-num px-2.5 py-2 text-right text-[var(--text-secondary)]">
                          {ev.choices?.length ?? 0}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {activeEvent ? (
            <section
              aria-label="随机事件详情编辑"
              className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="min-w-0">
                  <h3 translate="no" className="font-num truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
                    {activeEvent.id}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {EVENT_CATEGORY_LABELS[activeEvent.category]}
                  </p>
                </div>
                <ConfirmDeleteButton
                  key={`del_ev_${activeEventIdx}`}
                  compact
                  onConfirm={() => handleDeleteEvent(activeEventIdx)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ev-id" className={LABEL_CLS}>
                    事件 ID
                  </label>
                  <input
                    id="ev-id"
                    type="text"
                    name="event_id"
                    autoComplete="off"
                    spellCheck={false}
                    value={activeEvent.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      patchEventAt(activeEventIdx, (ev) => ({ ...ev, id: nextId }));
                    }}
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="ev-cat" className={LABEL_CLS}>
                    事件分类
                  </label>
                  <select
                    id="ev-cat"
                    name="event_category"
                    value={activeEvent.category}
                    onChange={(e) =>
                      patchEventAt(activeEventIdx, (ev) => ({
                        ...ev,
                        category: e.target.value as EventCategory,
                      }))
                    }
                    className={`${SELECT_CLS} mt-1`}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {EVENT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ev-cooldown" className={LABEL_CLS}>
                    冷却策略
                  </label>
                  <select
                    id="ev-cooldown"
                    name="event_cooldownPolicy"
                    value={activeEvent.cooldownPolicy}
                    onChange={(e) => {
                      const nextPolicy = e.target.value as CooldownPolicy;
                      patchEventAt(activeEventIdx, (ev) => {
                        const copy: GameEventConfig = { ...ev, cooldownPolicy: nextPolicy };
                        if (nextPolicy === 'COOLDOWN_YEARS') {
                          copy.cooldownYears = ev.cooldownYears ?? 3;
                        } else {
                          delete copy.cooldownYears;
                        }
                        return copy;
                      });
                    }}
                    className={`${SELECT_CLS} mt-1`}
                  >
                    {COOLDOWN_POLICIES.map((p) => (
                      <option key={p} value={p}>
                        {COOLDOWN_POLICY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ev-weight" className={LABEL_CLS}>
                      基础权重
                    </label>
                    <input
                      id="ev-weight"
                      type="number"
                      name="event_baseWeight"
                      autoComplete="off"
                      min={1}
                      step={1}
                      value={activeEvent.trigger.baseWeight}
                      onChange={(e) =>
                        patchEventAt(activeEventIdx, (ev) => ({
                          ...ev,
                          trigger: { ...ev.trigger, baseWeight: Number(e.target.value) || 1 },
                        }))
                      }
                      className={`${INPUT_CLS} font-num mt-1`}
                    />
                  </div>
                  {activeEvent.cooldownPolicy === 'COOLDOWN_YEARS' ? (
                    <div>
                      <label htmlFor="ev-cd-yrs" className={LABEL_CLS}>
                        冷却年数
                      </label>
                      <input
                        id="ev-cd-yrs"
                        type="number"
                        name="event_cooldownYears"
                        autoComplete="off"
                        min={1}
                        value={activeEvent.cooldownYears ?? 3}
                        onChange={(e) =>
                          patchEventAt(activeEventIdx, (ev) => ({
                            ...ev,
                            cooldownYears: Number(e.target.value) || 1,
                          }))
                        }
                        className={`${INPUT_CLS} font-num mt-1`}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Trigger Filters */}
              <div className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-base)]/60 p-2.5">
                <span className={LABEL_CLS}>触发条件 (trigger)</span>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label htmlFor="tr-min-y" className={LABEL_CLS}>
                      最小年份
                    </label>
                    <input
                      id="tr-min-y"
                      type="number"
                      name="tr_minYear"
                      autoComplete="off"
                      placeholder="不限…"
                      value={activeEvent.trigger.minYear ?? ''}
                      onChange={(e) =>
                        patchEventAt(activeEventIdx, (ev) => {
                          const next = { ...ev.trigger };
                          if (e.target.value === '') delete next.minYear;
                          else next.minYear = Number(e.target.value);
                          return { ...ev, trigger: next };
                        })
                      }
                      className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                    />
                  </div>
                  <div>
                    <label htmlFor="tr-max-y" className={LABEL_CLS}>
                      最大年份
                    </label>
                    <input
                      id="tr-max-y"
                      type="number"
                      name="tr_maxYear"
                      autoComplete="off"
                      placeholder="不限…"
                      value={activeEvent.trigger.maxYear ?? ''}
                      onChange={(e) =>
                        patchEventAt(activeEventIdx, (ev) => {
                          const next = { ...ev.trigger };
                          if (e.target.value === '') delete next.maxYear;
                          else next.maxYear = Number(e.target.value);
                          return { ...ev, trigger: next };
                        })
                      }
                      className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                    />
                  </div>
                  <div>
                    <label htmlFor="tr-min-age" className={LABEL_CLS}>
                      最小年龄
                    </label>
                    <input
                      id="tr-min-age"
                      type="number"
                      name="tr_minAge"
                      autoComplete="off"
                      placeholder="不限…"
                      value={activeEvent.trigger.minAge ?? ''}
                      onChange={(e) =>
                        patchEventAt(activeEventIdx, (ev) => {
                          const next = { ...ev.trigger };
                          if (e.target.value === '') delete next.minAge;
                          else next.minAge = Number(e.target.value);
                          return { ...ev, trigger: next };
                        })
                      }
                      className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                    />
                  </div>
                  <div>
                    <label htmlFor="tr-max-age" className={LABEL_CLS}>
                      最大年龄
                    </label>
                    <input
                      id="tr-max-age"
                      type="number"
                      name="tr_maxAge"
                      autoComplete="off"
                      placeholder="不限…"
                      value={activeEvent.trigger.maxAge ?? ''}
                      onChange={(e) =>
                        patchEventAt(activeEventIdx, (ev) => {
                          const next = { ...ev.trigger };
                          if (e.target.value === '') delete next.maxAge;
                          else next.maxAge = Number(e.target.value);
                          return { ...ev, trigger: next };
                        })
                      }
                      className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-muted)]">赛区:</span>
                  {REGIONS_LIST.map((r) => {
                    const active = activeEvent.trigger.regions?.includes(r) ?? false;
                    return (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          patchEventAt(activeEventIdx, (ev) => {
                            const next = { ...ev.trigger };
                            const updated = toggleArrayItem<Region>(next.regions, r);
                            if (updated) next.regions = updated;
                            else delete next.regions;
                            return { ...ev, trigger: next };
                          })
                        }
                        className={`font-num h-6 border px-1.5 text-[11px] transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                  <span className="ml-2 text-[11px] text-[var(--text-muted)]">档位:</span>
                  {TEAM_TIERS.map((tier) => {
                    const active = activeEvent.trigger.teamTiers?.includes(tier) ?? false;
                    return (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          patchEventAt(activeEventIdx, (ev) => {
                            const next = { ...ev.trigger };
                            const updated = toggleArrayItem<TeamTier>(next.teamTiers, tier);
                            if (updated) next.teamTiers = updated;
                            else delete next.teamTiers;
                            return { ...ev, trigger: next };
                          })
                        }
                        className={`font-num h-6 border px-1.5 text-[11px] transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {tier}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-muted)]">T位:</span>
                  {T_ROLE_IDS.map((role) => {
                    const active = activeEvent.trigger.tRoles?.includes(role) ?? false;
                    return (
                      <button
                        key={role}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          patchEventAt(activeEventIdx, (ev) => {
                            const next = { ...ev.trigger };
                            const updated = toggleArrayItem<TRole>(next.tRoles, role);
                            if (updated) next.tRoles = updated;
                            else delete next.tRoles;
                            return { ...ev, trigger: next };
                          })
                        }
                        className={`font-num h-6 border px-1.5 text-[11px] transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                  <span className="ml-2 text-[11px] text-[var(--text-muted)]">CT位:</span>
                  {CT_ROLE_IDS.map((role) => {
                    const active = activeEvent.trigger.ctRoles?.includes(role) ?? false;
                    return (
                      <button
                        key={role}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          patchEventAt(activeEventIdx, (ev) => {
                            const next = { ...ev.trigger };
                            const updated = toggleArrayItem<CTRole>(next.ctRoles, role);
                            if (updated) next.ctRoles = updated;
                            else delete next.ctRoles;
                            return { ...ev, trigger: next };
                          })
                        }
                        className={`font-num h-6 border px-1.5 text-[11px] transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="ev-text" className={LABEL_CLS}>
                  事件文本模板 (textTemplate)
                </label>
                <textarea
                  id="ev-text"
                  rows={3}
                  name="event_textTemplate"
                  value={activeEvent.textTemplate}
                  onChange={(e) =>
                    patchEventAt(activeEventIdx, (ev) => ({ ...ev, textTemplate: e.target.value }))
                  }
                  className={`${TEXTAREA_CLS} mt-1`}
                />
              </div>

              <EffectsEditor
                key={`eff_ev_${activeEventIdx}`}
                idPrefix={`ev_${activeEventIdx}`}
                effects={activeEvent.effects}
                onChange={(nextEff) =>
                  patchEventAt(activeEventIdx, (ev) => {
                    const copy = { ...ev };
                    if (Object.keys(nextEff).length === 0) delete copy.effects;
                    else copy.effects = nextEff;
                    return copy;
                  })
                }
              />

              <div>
                <label htmlFor="ev-quotes" className={LABEL_CLS}>
                  附加社区评论 (每行一条)
                </label>
                <TokenListInput
                  key={`quotes_ev_${activeEventIdx}`}
                  id="ev-quotes"
                  name="event_communityQuotes"
                  multiline
                  rows={2}
                  placeholder="可选，每行一条伪评论…"
                  values={activeEvent.communityQuotes ?? []}
                  onChange={(lines) =>
                    patchEventAt(activeEventIdx, (ev) => {
                      const copy = { ...ev };
                      if (lines.length === 0) delete copy.communityQuotes;
                      else copy.communityQuotes = lines;
                      return copy;
                    })
                  }
                  className={`${TEXTAREA_CLS} mt-1`}
                />
              </div>

              {/* Optional Event Choices */}
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex items-center justify-between">
                  <span className={LABEL_CLS}>
                    抉择分支 ({activeEvent.choices?.length ?? 0})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchEventAt(activeEventIdx, (ev) => {
                        const existing = ev.choices ?? [];
                        const additions: EventChoice[] =
                          existing.length === 0
                            ? [
                                {
                                  id: 'choice_a',
                                  label: '选项 A',
                                  autoWeight: 50,
                                  effects: { mentality: 1 },
                                  outcomeText: '{id} 选择了方案 A。',
                                },
                                {
                                  id: 'choice_b',
                                  label: '选项 B',
                                  autoWeight: 50,
                                  effects: { aura: 2 },
                                  outcomeText: '{id} 选择了方案 B。',
                                },
                              ]
                            : [
                                {
                                  id: nextUniqueId(
                                    'choice',
                                    existing.map((c) => c.id),
                                  ),
                                  label: `选项 ${existing.length + 1}`,
                                  autoWeight: 30,
                                  effects: {},
                                  outcomeText: '{id} 做出了新选择。',
                                },
                              ];
                        return { ...ev, choices: [...existing, ...additions] };
                      })
                    }
                    className={`${BTN_SECONDARY_CLS} h-7 px-2 text-[11px]`}
                  >
                    + 新增分支
                  </button>
                </div>

                {(activeEvent.choices ?? []).map((choice, cIdx) => {
                  const patchChoice = (updater: (c: EventChoice) => EventChoice) => {
                    patchEventAt(activeEventIdx, (ev) => ({
                      ...ev,
                      choices: (ev.choices ?? []).map((item, idx) =>
                        idx === cIdx ? updater(item) : item,
                      ),
                    }));
                  };

                  return (
                    <div
                      key={`ev_${activeEventIdx}_c_${cIdx}`}
                      className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-num text-[11px] font-semibold text-[var(--accent-gold)]">
                          分支 #{cIdx + 1} · {choice.id}
                        </span>
                        <ConfirmDeleteButton
                          key={`del_evc_${activeEventIdx}_${cIdx}`}
                          compact
                          onConfirm={() =>
                            patchEventAt(activeEventIdx, (ev) => {
                              const nextChoices = (ev.choices ?? []).filter((_, i) => i !== cIdx);
                              const copy = { ...ev };
                              if (nextChoices.length === 0) delete copy.choices;
                              else copy.choices = nextChoices;
                              return copy;
                            })
                          }
                        />
                      </div>
                      <div className="grid grid-cols-[120px_minmax(0,1fr)_80px] gap-2">
                        <input
                          type="text"
                          name={`c_${cIdx}_id`}
                          aria-label={`分支 ${cIdx + 1} ID`}
                          autoComplete="off"
                          spellCheck={false}
                          value={choice.id}
                          onChange={(e) => patchChoice((c) => ({ ...c, id: e.target.value }))}
                          className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
                        />
                        <input
                          type="text"
                          name={`c_${cIdx}_label`}
                          aria-label={`分支 ${cIdx + 1} 按钮文案`}
                          autoComplete="off"
                          value={choice.label}
                          onChange={(e) => patchChoice((c) => ({ ...c, label: e.target.value }))}
                          className={`${INPUT_CLS} h-7 px-2 text-[11px]`}
                        />
                        <input
                          type="number"
                          name={`c_${cIdx}_weight`}
                          aria-label={`分支 ${cIdx + 1} 转盘权重`}
                          autoComplete="off"
                          min={1}
                          value={choice.autoWeight}
                          onChange={(e) =>
                            patchChoice((c) => ({
                              ...c,
                              autoWeight: Number(e.target.value) || 1,
                            }))
                          }
                          className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
                        />
                      </div>
                      <textarea
                        rows={2}
                        name={`c_${cIdx}_outcome`}
                        aria-label={`分支 ${cIdx + 1} 结果文本`}
                        value={choice.outcomeText}
                        onChange={(e) =>
                          patchChoice((c) => ({ ...c, outcomeText: e.target.value }))
                        }
                        className={TEXTAREA_CLS}
                      />
                      <EffectsEditor
                        key={`eff_ev_${activeEventIdx}_c_${cIdx}`}
                        idPrefix={`ev_${activeEventIdx}_c_${cIdx}`}
                        label="分支影响"
                        effects={choice.effects}
                        onChange={(nextEff) => patchChoice((c) => ({ ...c, effects: nextEff }))}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Sub-view 3: Achievements */}
      {subView === 'achievements' ? (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_440px]">
          <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-3 py-2 font-medium">成就名称 / ID</th>
                  <th className="px-2.5 py-2 font-medium">作用域</th>
                  <th className="px-2.5 py-2 font-medium">互斥组</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredAchievements.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-[var(--text-secondary)]">
                      无匹配成就
                    </td>
                  </tr>
                ) : (
                  filteredAchievements.map(({ ach, idx }) => {
                    const isSelected = activeAchIdx === idx;
                    return (
                      <tr
                        key={`ach_${idx}`}
                        className={`transition-[background-color] duration-150 ${
                          isSelected
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-elevated)]/50'
                        }`}
                      >
                        <td className="max-w-[340px] px-3 py-2">
                          <button
                            type="button"
                            aria-current={isSelected ? 'true' : undefined}
                            onClick={() => setSelectedAchIdx(idx)}
                            className="block w-full text-left"
                          >
                            <span className="block truncate font-semibold text-[var(--text-primary)]">
                              {ach.name}
                            </span>
                            <span
                              translate="no"
                              className="font-num block truncate text-[11px] text-[var(--text-muted)]"
                            >
                              {ach.id}
                            </span>
                          </button>
                        </td>
                        <td className="px-2.5 py-2">
                          <span
                            translate="no"
                            className={`font-num inline-block border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                              ach.scope === 'worldline'
                                ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                                : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {ach.scope.toUpperCase()}
                          </span>
                        </td>
                        <td translate="no" className="font-num px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                          {ach.exclusiveGroup ?? '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {activeAch ? (
            <section
              aria-label="成就详情编辑"
              className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="min-w-0">
                  <h3 className="truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
                    {activeAch.name}
                  </h3>
                  <p translate="no" className="font-num truncate text-[11px] text-[var(--text-muted)]">
                    {activeAch.id}
                  </p>
                </div>
                <ConfirmDeleteButton
                  key={`del_ach_${activeAchIdx}`}
                  compact
                  onConfirm={() => handleDeleteAchievement(activeAchIdx)}
                />
              </div>

              <div className="space-y-2.5">
                <div>
                  <label htmlFor="ach-id" className={LABEL_CLS}>
                    成就 ID
                  </label>
                  <input
                    id="ach-id"
                    type="text"
                    name="ach_id"
                    autoComplete="off"
                    spellCheck={false}
                    value={activeAch.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      patchAchAt(activeAchIdx, (a) => ({ ...a, id: nextId }));
                    }}
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="ach-name" className={LABEL_CLS}>
                    成就名称
                  </label>
                  <input
                    id="ach-name"
                    type="text"
                    name="ach_name"
                    autoComplete="off"
                    value={activeAch.name}
                    onChange={(e) =>
                      patchAchAt(activeAchIdx, (a) => ({ ...a, name: e.target.value }))
                    }
                    className={`${INPUT_CLS} mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="ach-desc" className={LABEL_CLS}>
                    解锁描述
                  </label>
                  <textarea
                    id="ach-desc"
                    rows={3}
                    name="ach_desc"
                    value={activeAch.desc}
                    onChange={(e) =>
                      patchAchAt(activeAchIdx, (a) => ({ ...a, desc: e.target.value }))
                    }
                    className={`${TEXTAREA_CLS} mt-1`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="ach-scope" className={LABEL_CLS}>
                      作用域
                    </label>
                    <select
                      id="ach-scope"
                      name="ach_scope"
                      value={activeAch.scope}
                      onChange={(e) =>
                        patchAchAt(activeAchIdx, (a) => ({
                          ...a,
                          scope: e.target.value as AchievementScope,
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      <option value="worldline">worldline</option>
                      <option value="local">local</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ach-group" className={LABEL_CLS}>
                      互斥组 (可选)
                    </label>
                    <input
                      id="ach-group"
                      type="text"
                      name="ach_exclusiveGroup"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="如 loyalty_group…"
                      value={activeAch.exclusiveGroup ?? ''}
                      onChange={(e) =>
                        patchAchAt(activeAchIdx, (a) => {
                          const val = e.target.value.trim();
                          const copy = { ...a };
                          if (!val) delete copy.exclusiveGroup;
                          else copy.exclusiveGroup = val;
                          return copy;
                        })
                      }
                      className={`${INPUT_CLS} font-num mt-1`}
                    />
                  </div>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
