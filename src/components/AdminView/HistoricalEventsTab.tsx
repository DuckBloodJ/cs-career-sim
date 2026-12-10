import { useMemo, useState } from 'react';
import { ERA_YEARS, HISTORICAL_SCOPES, PERIODS } from '../../admin/adminSchema';
import type {
  HistoricalEraEvent,
  HistoricalEventChoice,
  HistoricalEventScope,
  Period,
  TeamConfig,
} from '../../types';
import { TeamLogo } from '../TeamLogo';
import { ConfirmDeleteButton, EffectsEditor } from './AdminPrimitives';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  INPUT_CLS,
  LABEL_CLS,
  PERIOD_LABELS,
  SELECT_CLS,
  TEXTAREA_CLS,
  nextUniqueId,
} from './adminApi';

interface HistoricalEventsTabProps {
  historicalEvents: HistoricalEraEvent[];
  teams: TeamConfig[];
  saving: boolean;
  onUpdateHistoricalEvents: (next: HistoricalEraEvent[]) => void;
  onSaveHistoricalEvents: () => void;
}

export function HistoricalEventsTab({
  historicalEvents,
  teams,
  saving,
  onUpdateHistoricalEvents,
  onSaveHistoricalEvents,
}: HistoricalEventsTabProps) {
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'ALL' | HistoricalEventScope>('ALL');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(
    historicalEvents.length > 0 ? 0 : null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const yr = yearFilter === 'ALL' ? null : Number(yearFilter);
    return historicalEvents
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (yr !== null && item.year !== yr) return false;
        if (scopeFilter !== 'ALL' && item.scope !== scopeFilter) return false;
        if (!q) return true;
        return (
          item.id.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.involvedPrompt.toLowerCase().includes(q) ||
          item.observerNewsText.toLowerCase().includes(q) ||
          (item.targetTeamIds ?? []).some((tid) => tid.toLowerCase().includes(q))
        );
      });
  }, [historicalEvents, query, scopeFilter, yearFilter]);

  const activeIdx = useMemo(() => {
    if (historicalEvents.length === 0) return -1;
    if (selectedIdx !== null && selectedIdx >= 0 && selectedIdx < historicalEvents.length) {
      return selectedIdx;
    }
    return filtered[0]?.idx ?? 0;
  }, [filtered, historicalEvents, selectedIdx]);

  const activeItem = activeIdx >= 0 ? historicalEvents[activeIdx] ?? null : null;

  const patchItemAt = (
    targetIdx: number,
    updater: (entry: HistoricalEraEvent) => HistoricalEraEvent,
  ) => {
    onUpdateHistoricalEvents(
      historicalEvents.map((item, idx) => (idx === targetIdx ? updater(item) : item)),
    );
  };

  const handleAdd = () => {
    const defaultYear = yearFilter !== 'ALL' ? Number(yearFilter) : 2020;
    const newId = nextUniqueId(
      `hist_${defaultYear}`,
      historicalEvents.map((e) => e.id),
    );
    const created: HistoricalEraEvent = {
      id: newId,
      year: defaultYear,
      month: 8,
      period: 'late',
      scope: 'team_specific',
      targetTeamIds: [teams[0]?.id ?? 'heroic'],
      title: `${defaultYear} 历史节点事件`,
      involvedPrompt: '{team} 卷入重大历史节点，作为队内主力你必须表态。',
      involvedChoices: [
        {
          id: 'stay_loyal',
          label: '与队伍共进退',
          autoWeight: 55,
          resultText: '{id} 选择与 {team} 共担风波，队内凝聚力提升。',
          effects: { mentality: 2 },
        },
        {
          id: 'distance_self',
          label: '公开切割保全声誉',
          autoWeight: 45,
          resultText: '{id} 迅速表态划清界限，保住了个人风评。',
          effects: { aura: 3 },
        },
      ],
      observerNewsText: `${defaultYear} 年夏，赛场爆发重大历史事件，引发全网震动。`,
    };
    const nextIdx = historicalEvents.length;
    onUpdateHistoricalEvents([...historicalEvents, created]);
    setSelectedIdx(nextIdx);
  };

  const handleDelete = (targetIdx: number) => {
    const remaining = historicalEvents.filter((_, idx) => idx !== targetIdx);
    onUpdateHistoricalEvents(remaining);
    setSelectedIdx(remaining.length > 0 ? Math.min(targetIdx, remaining.length - 1) : null);
  };

  return (
    <div className="space-y-3" data-testid="admin-tab-historical-events">
      {/* Sticky Filter & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            name="hist_search"
            aria-label="搜索历史大事件"
            autoComplete="off"
            placeholder="搜索标题 / ID / 涉事战队…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${INPUT_CLS} w-[220px]`}
          />
          <select
            name="hist_year_filter"
            aria-label="按年份筛选历史事件"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className={`${SELECT_CLS} font-num w-[112px]`}
          >
            <option value="ALL">全部年份</option>
            {ERA_YEARS.map((y) => (
              <option key={y} value={String(y)}>
                {y} 年
              </option>
            ))}
          </select>
          <select
            name="hist_scope_filter"
            aria-label="按范围筛选历史事件"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'ALL' | HistoricalEventScope)}
            className={`${SELECT_CLS} w-[132px]`}
          >
            <option value="ALL">全部范围</option>
            <option value="era_global">全局时代事件</option>
            <option value="team_specific">战队专属事件</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={handleAdd} className={BTN_SECONDARY_CLS}>
            + 新增历史事件
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSaveHistoricalEvents}
            className={BTN_PRIMARY_CLS}
          >
            {saving ? '写入中…' : '保存 historicalEvents.json'}
          </button>
        </div>
      </div>

      {/* Empty State or Split Master-Detail */}
      {historicalEvents.length === 0 ? (
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-6 py-10 text-center">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            历史大事件库当前为空
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
            支持配置全局时代大事件与豪门专属历史事件的双分支（涉事抉择 / 旁观新闻）
          </p>
          <div className="mt-4">
            <button type="button" onClick={handleAdd} className={BTN_PRIMARY_CLS}>
              + 创建首条历史大事件
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_560px]">
          <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-3 py-2 font-medium">时间</th>
                  <th className="px-3 py-2 font-medium">标题 / ID</th>
                  <th className="px-2.5 py-2 font-medium">范围</th>
                  <th className="px-2.5 py-2 font-medium">涉事战队</th>
                  <th className="px-2.5 py-2 text-right font-medium">选项</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[var(--text-secondary)]">
                      无匹配历史事件
                    </td>
                  </tr>
                ) : (
                  filtered.map(({ item, idx }) => {
                    const isSelected = activeIdx === idx;
                    return (
                      <tr
                        key={`hist_${idx}`}
                        className={`transition-[background-color] duration-150 ${
                          isSelected
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-elevated)]/50'
                        }`}
                      >
                        <td className="font-num whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                          {item.year}.{String(item.month).padStart(2, '0')}·{PERIOD_LABELS[item.period]}
                        </td>
                        <td className="max-w-[260px] px-3 py-2">
                          <button
                            type="button"
                            aria-current={isSelected ? 'true' : undefined}
                            onClick={() => setSelectedIdx(idx)}
                            className="block w-full text-left"
                          >
                            <span className="block truncate font-semibold text-[var(--text-primary)]">
                              {item.title}
                            </span>
                            <span
                              translate="no"
                              className="font-num block truncate text-[11px] text-[var(--text-muted)]"
                            >
                              {item.id}
                            </span>
                          </button>
                        </td>
                        <td className="px-2.5 py-2">
                          <span
                            translate="no"
                            className={`font-num inline-block border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                              item.scope === 'era_global'
                                ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                                : 'border-[var(--accent-blue)] text-[#6ca6d9]'
                            }`}
                          >
                            {item.scope === 'era_global' ? 'GLOBAL' : 'TEAM'}
                          </span>
                        </td>
                        <td translate="no" className="font-num px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                          {item.scope === 'team_specific'
                            ? (item.targetTeamIds ?? []).join(', ') || '-'
                            : '全服时代'}
                        </td>
                        <td className="font-num px-2.5 py-2 text-right text-[var(--text-primary)]">
                          {item.involvedChoices.length}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {activeItem ? (
            <section
              aria-label="历史事件双分支编辑器"
              className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="min-w-0">
                  <h3 className="truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
                    {activeItem.title}
                  </h3>
                  <p translate="no" className="font-num truncate text-[11px] text-[var(--text-muted)]">
                    {activeItem.year}.{String(activeItem.month).padStart(2, '0')} · {activeItem.id}
                  </p>
                </div>
                <ConfirmDeleteButton
                  key={`del_hist_${activeIdx}`}
                  compact
                  onConfirm={() => handleDelete(activeIdx)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="h-id" className={LABEL_CLS}>
                    事件 ID
                  </label>
                  <input
                    id="h-id"
                    type="text"
                    name="hist_id"
                    autoComplete="off"
                    spellCheck={false}
                    value={activeItem.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      patchItemAt(activeIdx, (it) => ({ ...it, id: nextId }));
                    }}
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="h-title" className={LABEL_CLS}>
                    事件标题
                  </label>
                  <input
                    id="h-title"
                    type="text"
                    name="hist_title"
                    autoComplete="off"
                    value={activeItem.title}
                    onChange={(e) =>
                      patchItemAt(activeIdx, (it) => ({ ...it, title: e.target.value }))
                    }
                    className={`${INPUT_CLS} mt-1`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label htmlFor="h-year" className={LABEL_CLS}>
                    年份
                  </label>
                  <select
                    id="h-year"
                    name="hist_year"
                    value={String(activeItem.year)}
                    onChange={(e) =>
                      patchItemAt(activeIdx, (it) => ({ ...it, year: Number(e.target.value) }))
                    }
                    className={`${SELECT_CLS} font-num mt-1`}
                  >
                    {ERA_YEARS.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="h-month" className={LABEL_CLS}>
                    月份
                  </label>
                  <input
                    id="h-month"
                    type="number"
                    name="hist_month"
                    autoComplete="off"
                    min={1}
                    max={12}
                    value={activeItem.month}
                    onChange={(e) =>
                      patchItemAt(activeIdx, (it) => ({
                        ...it,
                        month: Number(e.target.value) || 1,
                      }))
                    }
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="h-period" className={LABEL_CLS}>
                    旬期
                  </label>
                  <select
                    id="h-period"
                    name="hist_period"
                    value={activeItem.period}
                    onChange={(e) =>
                      patchItemAt(activeIdx, (it) => ({
                        ...it,
                        period: e.target.value as Period,
                      }))
                    }
                    className={`${SELECT_CLS} mt-1`}
                  >
                    {PERIODS.map((p) => (
                      <option key={p} value={p}>
                        {PERIOD_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="h-scope" className={LABEL_CLS}>
                    范围
                  </label>
                  <select
                    id="h-scope"
                    name="hist_scope"
                    value={activeItem.scope}
                    onChange={(e) => {
                      const nextScope = e.target.value as HistoricalEventScope;
                      patchItemAt(activeIdx, (it) => {
                        const copy: HistoricalEraEvent = { ...it, scope: nextScope };
                        if (nextScope === 'team_specific') {
                          copy.targetTeamIds = it.targetTeamIds?.length
                            ? it.targetTeamIds
                            : [teams[0]?.id ?? 'heroic'];
                        } else {
                          delete copy.targetTeamIds;
                        }
                        return copy;
                      });
                    }}
                    className={`${SELECT_CLS} mt-1`}
                  >
                    {HISTORICAL_SCOPES.map((s) => (
                      <option key={s} value={s}>
                        {s === 'era_global' ? 'era_global' : 'team_specific'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeItem.scope === 'team_specific' ? (
                <div className="space-y-1.5">
                  <span className={LABEL_CLS}>
                    涉事战队 (targetTeamIds · 已选 {(activeItem.targetTeamIds ?? []).length})
                  </span>
                  <div className="overscroll-contain flex max-h-24 flex-wrap gap-1 overflow-y-auto border border-[var(--border-subtle)] bg-[var(--bg-base)] p-1.5">
                    {teams.map((team) => {
                      const active = (activeItem.targetTeamIds ?? []).includes(team.id);
                      return (
                        <button
                          key={team.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            patchItemAt(activeIdx, (it) => {
                              const current = it.targetTeamIds ?? [];
                              const next = current.includes(team.id)
                                ? current.filter((x) => x !== team.id)
                                : [...current, team.id];
                              return { ...it, targetTeamIds: next };
                            })
                          }
                          className={`font-num inline-flex h-6 items-center gap-1 border px-1.5 text-[11px] transition-[background-color,border-color] duration-150 ${
                            active
                              ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/20 text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <TeamLogo teamId={team.id} shortName={team.shortName} size="xs" />
                          <span translate="no">{team.id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div>
                <label htmlFor="h-source" className={LABEL_CLS}>
                  史实溯源链接 (Liquipedia / HLTV)
                </label>
                <input
                  id="h-source"
                  type="url"
                  name="hist_sourceUrl"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://liquipedia.net/counterstrike/…"
                  value={activeItem.sourceUrl ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    patchItemAt(activeIdx, (it) => {
                      const copy = { ...it };
                      if (!val) delete copy.sourceUrl;
                      else copy.sourceUrl = val;
                      return copy;
                    });
                  }}
                  className={`${INPUT_CLS} font-num mt-1`}
                />
              </div>

              {/* Branch A: Involved Player Choices */}
              <div className="space-y-2 border-l-2 border-l-[var(--accent-gold)] border border-[var(--border-subtle)] bg-[var(--bg-base)]/50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                    分支 A · 玩家涉事 (掌舵抉择 / 转盘加权)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchItemAt(activeIdx, (it) => ({
                        ...it,
                        involvedChoices: [
                          ...it.involvedChoices,
                          {
                            id: nextUniqueId(
                              'choice',
                              it.involvedChoices.map((c) => c.id),
                            ),
                            label: `抉择选项 ${it.involvedChoices.length + 1}`,
                            autoWeight: 35,
                            resultText: '{id} 做出了新的历史抉择。',
                            effects: {},
                          },
                        ],
                      }))
                    }
                    className={`${BTN_SECONDARY_CLS} h-7 px-2 text-[11px]`}
                  >
                    + 新增抉择项
                  </button>
                </div>

                <div>
                  <label htmlFor="h-prompt" className={LABEL_CLS}>
                    涉事弹窗提示 (involvedPrompt)
                  </label>
                  <textarea
                    id="h-prompt"
                    rows={2}
                    name="hist_involvedPrompt"
                    value={activeItem.involvedPrompt}
                    onChange={(e) =>
                      patchItemAt(activeIdx, (it) => ({ ...it, involvedPrompt: e.target.value }))
                    }
                    className={`${TEXTAREA_CLS} mt-1`}
                  />
                </div>

                <div className="space-y-2">
                  {activeItem.involvedChoices.map((choice, cIdx) => {
                    const patchChoice = (updater: (c: HistoricalEventChoice) => HistoricalEventChoice) => {
                      patchItemAt(activeIdx, (it) => ({
                        ...it,
                        involvedChoices: it.involvedChoices.map((c, idx) =>
                          idx === cIdx ? updater(c) : c,
                        ),
                      }));
                    };

                    return (
                      <div
                        key={`hist_${activeIdx}_ic_${cIdx}`}
                        className="space-y-1.5 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-num text-[11px] font-semibold text-[var(--text-primary)]">
                            选项 #{cIdx + 1}
                          </span>
                          <ConfirmDeleteButton
                            key={`del_hc_${activeIdx}_${cIdx}`}
                            compact
                            disabled={activeItem.involvedChoices.length <= 2}
                            onConfirm={() =>
                              patchItemAt(activeIdx, (it) => ({
                                ...it,
                                involvedChoices: it.involvedChoices.filter((_, idx) => idx !== cIdx),
                              }))
                            }
                          />
                        </div>
                        <div className="grid grid-cols-[110px_minmax(0,1fr)_76px] gap-1.5">
                          <input
                            type="text"
                            name={`hc_${cIdx}_id`}
                            aria-label={`涉事选项 ${cIdx + 1} ID`}
                            autoComplete="off"
                            spellCheck={false}
                            value={choice.id}
                            onChange={(e) => patchChoice((c) => ({ ...c, id: e.target.value }))}
                            className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
                          />
                          <input
                            type="text"
                            name={`hc_${cIdx}_label`}
                            aria-label={`涉事选项 ${cIdx + 1} 标签`}
                            autoComplete="off"
                            value={choice.label}
                            onChange={(e) => patchChoice((c) => ({ ...c, label: e.target.value }))}
                            className={`${INPUT_CLS} h-7 px-2 text-[11px]`}
                          />
                          <input
                            type="number"
                            name={`hc_${cIdx}_weight`}
                            aria-label={`涉事选项 ${cIdx + 1} 权重`}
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
                          name={`hc_${cIdx}_result`}
                          aria-label={`涉事选项 ${cIdx + 1} 结果文本`}
                          value={choice.resultText}
                          onChange={(e) =>
                            patchChoice((c) => ({ ...c, resultText: e.target.value }))
                          }
                          className={TEXTAREA_CLS}
                        />
                        <EffectsEditor
                          key={`eff_hist_${activeIdx}_${cIdx}`}
                          idPrefix={`hist_${activeIdx}_${cIdx}`}
                          label="选项数值影响"
                          effects={choice.effects}
                          onChange={(nextEff) => patchChoice((c) => ({ ...c, effects: nextEff }))}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Branch B: Observer Silent Historical News */}
              <div className="space-y-1.5 border-l-2 border-l-[var(--accent-blue)] border border-[var(--border-subtle)] bg-[var(--bg-base)]/50 p-2.5">
                <label
                  htmlFor="h-observer"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#6ca6d9]"
                >
                  分支 B · 玩家旁观 (静默历史新闻 observerNewsText)
                </label>
                <textarea
                  id="h-observer"
                  rows={2}
                  name="hist_observerNewsText"
                  value={activeItem.observerNewsText}
                  onChange={(e) =>
                    patchItemAt(activeIdx, (it) => ({ ...it, observerNewsText: e.target.value }))
                  }
                  className={TEXTAREA_CLS}
                />
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
