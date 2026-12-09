import { useMemo, useState } from 'react';
import {
  ERA_YEARS,
  GAME_VERSIONS,
  INVITE_RULES,
  PERIODS,
  REGIONS_LIST,
  REGION_SCOPES,
  TEAM_TIERS,
  TOURNAMENT_FORMATS,
  TOURNAMENT_TIERS,
} from '../../admin/adminSchema';
import type {
  EraYearConfig,
  GameVersion,
  InviteRule,
  Period,
  Region,
  RegionScope,
  TeamConfig,
  TeamSnapshot,
  TeamTier,
  TournamentFormat,
  TournamentScheduleItem,
  TournamentTier,
} from '../../types';
import { CountryFlag } from '../CountryFlag';
import { TeamLogo } from '../TeamLogo';
import { ConfirmDeleteButton } from './AdminPrimitives';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  FORMAT_LABELS,
  INPUT_CLS,
  LABEL_CLS,
  PERIOD_LABELS,
  SELECT_CLS,
  sortScheduleChronologically,
  splitCommaList,
} from './adminApi';

interface ScheduleTeamsTabProps {
  eras: Record<string, EraYearConfig>;
  teams: TeamConfig[];
  dirtyYears: ReadonlySet<string>;
  teamsDirty: boolean;
  saving: boolean;
  onUpdateEra: (yearKey: string, nextEra: EraYearConfig) => void;
  onUpdateTeams: (nextTeams: TeamConfig[]) => void;
  onSaveEra: (yearKey: string) => void;
  onSaveTeams: () => void;
}

type SubView = 'eras' | 'teams';

export function ScheduleTeamsTab({
  eras,
  teams,
  dirtyYears,
  teamsDirty,
  saving,
  onUpdateEra,
  onUpdateTeams,
  onSaveEra,
  onSaveTeams,
}: ScheduleTeamsTabProps) {
  const [subView, setSubView] = useState<SubView>('eras');
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [eraQuery, setEraQuery] = useState('');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);

  const [teamQuery, setTeamQuery] = useState('');
  const [teamRegionFilter, setTeamRegionFilter] = useState<'ALL' | Region>('ALL');
  const [teamYearFilter, setTeamYearFilter] = useState<string>('ALL');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(teams[0]?.id ?? null);

  const activeEra = eras[selectedYear] ?? eras['2026'] ?? Object.values(eras)[0];

  const eligibleTeamsForYear = useMemo(() => {
    const yr = activeEra?.year ?? 2026;
    return teams.filter((t) => t.snapshots.some((s) => s.years[0] <= yr && yr <= s.years[1]));
  }, [activeEra?.year, teams]);

  const filteredSchedule = useMemo(() => {
    if (!activeEra) return [];
    const q = eraQuery.trim().toLowerCase();
    if (!q) return activeEra.schedule;
    return activeEra.schedule.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.tier.toLowerCase().includes(q) ||
        (item.format ?? '').toLowerCase().includes(q),
    );
  }, [activeEra, eraQuery]);

  const activeTournament = useMemo(() => {
    if (!activeEra) return null;
    if (selectedTournamentId) {
      const found = activeEra.schedule.find((t) => t.id === selectedTournamentId);
      if (found) return found;
    }
    return filteredSchedule[0] ?? activeEra.schedule[0] ?? null;
  }, [activeEra, filteredSchedule, selectedTournamentId]);

  const filteredTeams = useMemo(() => {
    const q = teamQuery.trim().toLowerCase();
    const yrNum = teamYearFilter === 'ALL' ? null : Number(teamYearFilter);
    return teams.filter((team) => {
      if (teamRegionFilter !== 'ALL' && team.region !== teamRegionFilter) return false;
      if (yrNum !== null && !team.snapshots.some((s) => s.years[0] <= yrNum && yrNum <= s.years[1])) {
        return false;
      }
      if (!q) return true;
      const rosterHit = team.snapshots.some((s) =>
        s.coreRoster.some((p) => p.toLowerCase().includes(q)),
      );
      return (
        team.id.toLowerCase().includes(q) ||
        team.name.toLowerCase().includes(q) ||
        team.shortName.toLowerCase().includes(q) ||
        rosterHit
      );
    });
  }, [teams, teamQuery, teamRegionFilter, teamYearFilter]);

  const activeTeam = useMemo(() => {
    if (selectedTeamId) {
      const found = teams.find((t) => t.id === selectedTeamId);
      if (found) return found;
    }
    return filteredTeams[0] ?? teams[0] ?? null;
  }, [filteredTeams, selectedTeamId, teams]);

  const patchEra = (updater: (era: EraYearConfig) => EraYearConfig) => {
    if (!activeEra) return;
    onUpdateEra(String(activeEra.year), updater(activeEra));
  };

  const patchTournament = (
    targetId: string,
    updater: (item: TournamentScheduleItem) => TournamentScheduleItem,
  ) => {
    patchEra((era) => ({
      ...era,
      schedule: era.schedule.map((item) => (item.id === targetId ? updater(item) : item)),
    }));
  };

  const handleAddTournament = () => {
    if (!activeEra) return;
    const yr = activeEra.year;
    const seedTeams = eligibleTeamsForYear.slice(0, 4).map((t) => t.id);
    const participants =
      seedTeams.length >= 4 ? seedTeams : teams.slice(0, 4).map((t) => t.id);
    const newId = `custom_event_${yr}_${activeEra.schedule.length + 1}`;
    const lastItem = activeEra.schedule[activeEra.schedule.length - 1];
    const nextMonth = Math.min(12, Math.max(1, (lastItem?.month ?? 11) + (lastItem?.period === 'late' ? 1 : 0)));
    const nextPeriod: Period =
      lastItem?.period === 'early' ? 'mid' : lastItem?.period === 'mid' ? 'late' : 'late';

    const created: TournamentScheduleItem = {
      id: newId,
      name: `新增赛事 ${yr}`,
      month: nextMonth,
      period: nextPeriod,
      tier: 'T1',
      format: 'gsl_groups',
      lodLevel: 2,
      regionScope: 'GLOBAL',
      crossRegionInvite: true,
      hasQualifier: true,
      finalFormat: 'BO3',
      stages: ['GroupStage', 'Playoffs'],
      participants,
      realFinalists: [participants[0] ?? 'vitality', participants[1] ?? 'navi'],
      realWinner: participants[0] ?? 'vitality',
    };
    patchEra((era) => ({
      ...era,
      schedule: [...era.schedule, created],
    }));
    setSelectedTournamentId(newId);
  };

  const handleDeleteTournament = (id: string) => {
    if (!activeEra) return;
    const remaining = activeEra.schedule.filter((item) => item.id !== id);
    patchEra((era) => ({ ...era, schedule: remaining }));
    if (selectedTournamentId === id) {
      setSelectedTournamentId(remaining[0]?.id ?? null);
    }
  };

  const patchTeam = (teamId: string, updater: (team: TeamConfig) => TeamConfig) => {
    onUpdateTeams(teams.map((t) => (t.id === teamId ? updater(t) : t)));
  };

  const handleAddTeam = () => {
    const newId = `custom_team_${teams.length + 1}`;
    const created: TeamConfig = {
      id: newId,
      name: `New Squad ${teams.length + 1}`,
      shortName: `NS${String(teams.length + 1).slice(-2)}`,
      region: 'EU',
      countryCode: 'EU',
      isInternational: true,
      snapshots: [
        {
          years: [2024, 2027],
          tier: 'B',
          basePower: 74,
          permaban: 'Vertigo',
          strongMaps: ['Mirage', 'Inferno'],
          coreRoster: ['Player1', 'Player2', 'Player3', 'Player4', 'Player5'],
          tags: ['新锐战队'],
        },
      ],
    };
    onUpdateTeams([...teams, created]);
    setSelectedTeamId(newId);
  };

  const handleDeleteTeam = (teamId: string) => {
    const remaining = teams.filter((t) => t.id !== teamId);
    onUpdateTeams(remaining);
    if (selectedTeamId === teamId) {
      setSelectedTeamId(remaining[0]?.id ?? null);
    }
  };

  return (
    <div className="space-y-3" data-testid="admin-tab-schedule-teams">
      {/* Sub-mode switcher + Sticky Filter / Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5">
        <div
          role="group"
          aria-label="赛事与阵容子视图"
          className="inline-flex divide-x divide-[var(--border-subtle)] border border-[var(--border-strong)] bg-[var(--bg-base)]"
        >
          <button
            type="button"
            aria-pressed={subView === 'eras'}
            data-subtab="eras"
            onClick={() => setSubView('eras')}
            className={`h-8 px-3 text-[12px] transition-[background-color,color] duration-150 focus-visible:relative focus-visible:z-10 ${
              subView === 'eras'
                ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            历年赛程与图池 <span className="font-num ml-1 text-[11px]">(14)</span>
          </button>
          <button
            type="button"
            aria-pressed={subView === 'teams'}
            data-subtab="teams"
            onClick={() => setSubView('teams')}
            className={`h-8 px-3 text-[12px] transition-[background-color,color] duration-150 focus-visible:relative focus-visible:z-10 ${
              subView === 'teams'
                ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            战队阵容快照 <span className="font-num ml-1 text-[11px]">({teams.length})</span>
            {teamsDirty ? (
              <span className="ml-1.5 inline-block h-1.5 w-1.5 bg-[var(--accent-gold)]" aria-hidden="true" />
            ) : null}
          </button>
        </div>

        {subView === 'eras' && activeEra ? (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              name="era_schedule_search"
              aria-label="搜索本年赛程"
              autoComplete="off"
              spellCheck={false}
              placeholder="搜索赛事名 / ID / 赛制…"
              value={eraQuery}
              onChange={(e) => setEraQuery(e.target.value)}
              className={`${INPUT_CLS} max-w-[240px]`}
            />
            <button
              type="button"
              onClick={() =>
                patchEra((era) => ({
                  ...era,
                  schedule: sortScheduleChronologically(era.schedule),
                }))
              }
              className={BTN_SECONDARY_CLS}
            >
              按时间排序
            </button>
            <button type="button" onClick={handleAddTournament} className={BTN_SECONDARY_CLS}>
              + 新增赛事
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveEra(String(activeEra.year))}
              className={BTN_PRIMARY_CLS}
            >
              {saving ? '写入中…' : `保存 ${activeEra.year}.json`}
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="search"
              name="team_search"
              aria-label="搜索战队或阵容选手"
              autoComplete="off"
              spellCheck={false}
              placeholder="搜索队名 / ID / 选手…"
              value={teamQuery}
              onChange={(e) => setTeamQuery(e.target.value)}
              className={`${INPUT_CLS} max-w-[220px]`}
            />
            <select
              name="team_region_filter"
              aria-label="按赛区筛选战队"
              value={teamRegionFilter}
              onChange={(e) => setTeamRegionFilter(e.target.value as 'ALL' | Region)}
              className={`${SELECT_CLS} w-[104px]`}
            >
              <option value="ALL">全部赛区</option>
              {REGIONS_LIST.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              name="team_year_filter"
              aria-label="按活跃年份筛选战队"
              value={teamYearFilter}
              onChange={(e) => setTeamYearFilter(e.target.value)}
              className={`${SELECT_CLS} font-num w-[112px]`}
            >
              <option value="ALL">全部年份</option>
              {ERA_YEARS.map((y) => (
                <option key={y} value={String(y)}>
                  {y} 年
                </option>
              ))}
            </select>
            <button type="button" onClick={handleAddTeam} className={BTN_SECONDARY_CLS}>
              + 新增战队
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onSaveTeams}
              className={BTN_PRIMARY_CLS}
            >
              {saving ? '写入中…' : '保存 teams.json'}
            </button>
          </div>
        )}
      </div>

      {subView === 'eras' && activeEra ? (
        <div className="space-y-3">
          {/* Year Strip (2014..2027) */}
          <div
            role="group"
            aria-label="选择年份"
            className="flex flex-wrap border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
          >
            {ERA_YEARS.map((yr) => {
              const key = String(yr);
              const isSelected = String(activeEra.year) === key;
              const isDirty = dirtyYears.has(key);
              return (
                <button
                  key={yr}
                  type="button"
                  aria-pressed={isSelected}
                  data-era-year={yr}
                  onClick={() => {
                    setSelectedYear(key);
                    setSelectedTournamentId(null);
                  }}
                  className={`font-num relative flex h-9 flex-1 min-w-[68px] items-center justify-center gap-1 border-r border-[var(--border-subtle)] px-2 text-[12px] transition-[background-color,color] duration-150 focus-visible:relative focus-visible:z-10 ${
                    isSelected
                      ? 'border-b-2 border-b-[var(--accent-blue)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{yr}</span>
                  {isDirty ? (
                    <>
                      <span className="h-1.5 w-1.5 bg-[var(--accent-gold)]" aria-hidden="true" />
                      <span className="sr-only">未保存</span>
                    </>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Era Metadata & Active Map Pool Strip */}
          <section
            aria-label={`${activeEra.year} 赛季规则与现役图池`}
            className="grid grid-cols-1 gap-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3 lg:grid-cols-[280px_minmax(0,1fr)]"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="era-version" className={LABEL_CLS}>
                  游戏版本
                </label>
                <select
                  id="era-version"
                  name="era_gameVersion"
                  value={activeEra.gameVersion}
                  onChange={(e) =>
                    patchEra((era) => ({ ...era, gameVersion: e.target.value as GameVersion }))
                  }
                  className={`${SELECT_CLS} font-num mt-1`}
                >
                  {GAME_VERSIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="era-invite" className={LABEL_CLS}>
                  邀请制度
                </label>
                <select
                  id="era-invite"
                  name="era_inviteRule"
                  value={activeEra.inviteRule}
                  onChange={(e) =>
                    patchEra((era) => ({ ...era, inviteRule: e.target.value as InviteRule }))
                  }
                  className={`${SELECT_CLS} font-num mt-1`}
                >
                  {INVITE_RULES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label htmlFor="era-events" className={LABEL_CLS}>
                  时代事件 ID (逗号分隔)
                </label>
                <input
                  id="era-events"
                  type="text"
                  name="era_events"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="如 cs2_release_2023…"
                  value={activeEra.eraEvents.join(', ')}
                  onChange={(e) =>
                    patchEra((era) => ({ ...era, eraEvents: splitCommaList(e.target.value) }))
                  }
                  className={`${INPUT_CLS} font-num mt-1`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={LABEL_CLS}>现役服役图池 (activeMapPool)</span>
                <span
                  className={`font-num text-[11px] font-semibold ${
                    activeEra.activeMapPool.length === 7
                      ? 'text-[var(--accent-green)]'
                      : 'text-[#e07070]'
                  }`}
                >
                  {activeEra.activeMapPool.length} / 7
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-7">
                {activeEra.activeMapPool.map((mapName, idx) => (
                  <input
                    key={`map_${idx}`}
                    type="text"
                    name={`era_map_${idx}`}
                    aria-label={`服役地图 ${idx + 1}`}
                    autoComplete="off"
                    spellCheck={false}
                    value={mapName}
                    onChange={(e) =>
                      patchEra((era) => {
                        const nextPool = [...era.activeMapPool];
                        nextPool[idx] = e.target.value;
                        return { ...era, activeMapPool: nextPool };
                      })
                    }
                    className={`${INPUT_CLS} font-num px-2 text-[12px]`}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Split Master Table + Tournament Inspector */}
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_480px]">
            {/* Master Schedule Table */}
            <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="px-3 py-2 font-medium">时间</th>
                    <th className="px-3 py-2 font-medium">赛事名称 / ID</th>
                    <th className="px-2.5 py-2 font-medium">级别</th>
                    <th className="px-2.5 py-2 font-medium">赛制</th>
                    <th className="px-2.5 py-2 font-medium">决赛</th>
                    <th className="px-2.5 py-2 text-right font-medium">队数</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredSchedule.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-[var(--text-secondary)]">
                        无匹配赛事，请调整筛选条件或点击“+ 新增赛事”
                      </td>
                    </tr>
                  ) : (
                    filteredSchedule.map((item) => {
                      const isSelected = activeTournament?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          className={`transition-[background-color] duration-150 ${
                            isSelected
                              ? 'bg-[var(--bg-elevated)]'
                              : 'hover:bg-[var(--bg-elevated)]/50'
                          }`}
                        >
                          <td className="font-num whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                            {String(item.month).padStart(2, '0')}月·{PERIOD_LABELS[item.period]}
                          </td>
                          <td className="max-w-[260px] px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setSelectedTournamentId(item.id)}
                              className="block w-full text-left"
                            >
                              <span className="block truncate font-semibold text-[var(--text-primary)]">
                                {item.name}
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
                                item.tier === 'MAJOR'
                                  ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                                  : item.tier === 'T1'
                                    ? 'border-[var(--accent-blue)] text-[#6ca6d9]'
                                    : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {item.tier}
                            </span>
                          </td>
                          <td className="font-num whitespace-nowrap px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                            <span translate="no">{item.format ?? 'fallback'}</span>
                          </td>
                          <td className="font-num whitespace-nowrap px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                            <span translate="no">{item.finalFormat}</span>
                          </td>
                          <td className="font-num px-2.5 py-2 text-right text-[var(--text-primary)]">
                            {item.participants.length}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Tournament Inspector */}
            {activeTournament ? (
              <section
                aria-label="赛事详情编辑"
                className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
                      {activeTournament.name}
                    </h3>
                    <p translate="no" className="font-num truncate text-[11px] text-[var(--text-muted)]">
                      {activeEra.year} · {activeTournament.id}
                    </p>
                  </div>
                  <ConfirmDeleteButton
                    key={`del_t_${activeEra.year}_${activeTournament.id}`}
                    compact
                    onConfirm={() => handleDeleteTournament(activeTournament.id)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="t-id" className={LABEL_CLS}>
                      赛事 ID
                    </label>
                    <input
                      id="t-id"
                      type="text"
                      name="tournament_id"
                      autoComplete="off"
                      spellCheck={false}
                      value={activeTournament.id}
                      onChange={(e) => {
                        const oldId = activeTournament.id;
                        const nextId = e.target.value;
                        patchTournament(oldId, (it) => ({ ...it, id: nextId }));
                        setSelectedTournamentId(nextId);
                      }}
                      className={`${INPUT_CLS} font-num mt-1`}
                    />
                  </div>
                  <div>
                    <label htmlFor="t-name" className={LABEL_CLS}>
                      赛事名称
                    </label>
                    <input
                      id="t-name"
                      type="text"
                      name="tournament_name"
                      autoComplete="off"
                      value={activeTournament.name}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          name: e.target.value,
                        }))
                      }
                      className={`${INPUT_CLS} mt-1`}
                    />
                  </div>

                  <div>
                    <label htmlFor="t-month" className={LABEL_CLS}>
                      月份 (1-12)
                    </label>
                    <input
                      id="t-month"
                      type="number"
                      name="tournament_month"
                      min={1}
                      max={12}
                      value={activeTournament.month}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          month: Number(e.target.value) || 1,
                        }))
                      }
                      className={`${INPUT_CLS} font-num mt-1`}
                    />
                  </div>
                  <div>
                    <label htmlFor="t-period" className={LABEL_CLS}>
                      旬期 (period)
                    </label>
                    <select
                      id="t-period"
                      name="tournament_period"
                      value={activeTournament.period}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          period: e.target.value as Period,
                        }))
                      }
                      className={`${SELECT_CLS} mt-1`}
                    >
                      {PERIODS.map((p) => (
                        <option key={p} value={p}>
                          {PERIOD_LABELS[p]} ({p})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="t-tier" className={LABEL_CLS}>
                      赛事级别 (tier)
                    </label>
                    <select
                      id="t-tier"
                      name="tournament_tier"
                      value={activeTournament.tier}
                      onChange={(e) => {
                        const nextTier = e.target.value as TournamentTier;
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          tier: nextTier,
                          lodLevel: nextTier === 'MAJOR' ? 3 : it.lodLevel,
                        }));
                      }}
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      {TOURNAMENT_TIERS.map((tier) => (
                        <option key={tier} value={tier}>
                          {tier}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="t-format" className={LABEL_CLS}>
                      赛制 (format)
                    </label>
                    <select
                      id="t-format"
                      name="tournament_format"
                      value={activeTournament.format ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        patchTournament(activeTournament.id, (it) => {
                          if (!val) {
                            const copy = { ...it };
                            delete copy.format;
                            return copy;
                          }
                          return { ...it, format: val as TournamentFormat };
                        });
                      }}
                      className={`${SELECT_CLS} mt-1`}
                    >
                      <option value="">未显式标注 (兼容回退)</option>
                      {TOURNAMENT_FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {FORMAT_LABELS[fmt]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="t-lod" className={LABEL_CLS}>
                      LOD 层级
                    </label>
                    <select
                      id="t-lod"
                      name="tournament_lod"
                      value={String(activeTournament.lodLevel)}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          lodLevel: Number(e.target.value) as 1 | 2 | 3,
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      <option value="1">1 (T2 紧凑)</option>
                      <option value="2">2 (常规 T1)</option>
                      <option value="3">3 (Major / 殿堂实况)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="t-final-format" className={LABEL_CLS}>
                      决赛赛制
                    </label>
                    <select
                      id="t-final-format"
                      name="tournament_finalFormat"
                      value={activeTournament.finalFormat}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          finalFormat: e.target.value as 'BO3' | 'BO5',
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      <option value="BO3">BO3</option>
                      <option value="BO5">BO5</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="t-region" className={LABEL_CLS}>
                      赛区范围
                    </label>
                    <select
                      id="t-region"
                      name="tournament_regionScope"
                      value={activeTournament.regionScope}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          regionScope: e.target.value as RegionScope,
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      {REGION_SCOPES.map((rs) => (
                        <option key={rs} value={rs}>
                          {rs}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="t-stages" className={LABEL_CLS}>
                      阶段列表 (逗号分隔)
                    </label>
                    <input
                      id="t-stages"
                      type="text"
                      name="tournament_stages"
                      autoComplete="off"
                      spellCheck={false}
                      value={activeTournament.stages.join(', ')}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          stages: splitCommaList(e.target.value),
                        }))
                      }
                      className={`${INPUT_CLS} font-num mt-1`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-0.5 text-[12px] text-[var(--text-primary)]">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="tournament_crossRegion"
                      checked={activeTournament.crossRegionInvite}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          crossRegionInvite: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent-blue)]"
                    />
                    <span>允许跨区直邀</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="tournament_hasQualifier"
                      checked={activeTournament.hasQualifier}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          hasQualifier: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent-blue)]"
                    />
                    <span>包含预选赛通道</span>
                  </label>
                </div>

                {/* Participants Picker */}
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="t-participants" className={LABEL_CLS}>
                      参赛队伍 ID ({activeTournament.participants.length} 支)
                    </label>
                    <span className="font-num text-[11px] text-[var(--text-muted)]">
                      {activeEra.year} 可用队 {eligibleTeamsForYear.length}
                    </span>
                  </div>
                  <input
                    id="t-participants"
                    type="text"
                    name="tournament_participants"
                    autoComplete="off"
                    spellCheck={false}
                    value={activeTournament.participants.join(', ')}
                    onChange={(e) =>
                      patchTournament(activeTournament.id, (it) => ({
                        ...it,
                        participants: splitCommaList(e.target.value),
                      }))
                    }
                    className={`${INPUT_CLS} font-num`}
                  />
                  <div className="overscroll-contain flex max-h-24 flex-wrap gap-1 overflow-y-auto border border-[var(--border-subtle)] bg-[var(--bg-base)] p-1.5">
                    {eligibleTeamsForYear.map((team) => {
                      const active = activeTournament.participants.includes(team.id);
                      return (
                        <button
                          key={team.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            patchTournament(activeTournament.id, (it) => {
                              const exists = it.participants.includes(team.id);
                              return {
                                ...it,
                                participants: exists
                                  ? it.participants.filter((id) => id !== team.id)
                                  : [...it.participants, team.id],
                              };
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

                {/* Historical Anchor Finalists & Winner */}
                <div className="grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <div>
                    <label htmlFor="t-fin-0" className={LABEL_CLS}>
                      史实决赛队 A
                    </label>
                    <select
                      id="t-fin-0"
                      name="tournament_finalist_a"
                      value={activeTournament.realFinalists[0]}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          realFinalists: [e.target.value, it.realFinalists[1]],
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      {activeTournament.participants.map((tid) => (
                        <option key={tid} value={tid}>
                          {tid}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="t-fin-1" className={LABEL_CLS}>
                      史实决赛队 B
                    </label>
                    <select
                      id="t-fin-1"
                      name="tournament_finalist_b"
                      value={activeTournament.realFinalists[1]}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          realFinalists: [it.realFinalists[0], e.target.value],
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      {activeTournament.participants.map((tid) => (
                        <option key={tid} value={tid}>
                          {tid}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="t-winner" className={LABEL_CLS}>
                      史实冠军
                    </label>
                    <select
                      id="t-winner"
                      name="tournament_realWinner"
                      value={activeTournament.realWinner}
                      onChange={(e) =>
                        patchTournament(activeTournament.id, (it) => ({
                          ...it,
                          realWinner: e.target.value,
                        }))
                      }
                      className={`${SELECT_CLS} font-num mt-1`}
                    >
                      {activeTournament.realFinalists.map((tid) => (
                        <option key={tid} value={tid}>
                          {tid}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      ) : (
        /* Sub-view B: Teams & Annual Roster Snapshots */
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_520px]">
          <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-3 py-2 font-medium">战队</th>
                  <th className="px-2.5 py-2 font-medium">缩写</th>
                  <th className="px-2.5 py-2 font-medium">赛区</th>
                  <th className="px-2.5 py-2 font-medium">覆盖区间</th>
                  <th className="px-2.5 py-2 text-right font-medium">快照数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredTeams.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[var(--text-secondary)]">
                      无匹配战队记录
                    </td>
                  </tr>
                ) : (
                  filteredTeams.map((team) => {
                    const isSelected = activeTeam?.id === team.id;
                    const minYear = Math.min(...team.snapshots.map((s) => s.years[0]));
                    const maxYear = Math.max(...team.snapshots.map((s) => s.years[1]));
                    return (
                      <tr
                        key={team.id}
                        className={`transition-[background-color] duration-150 ${
                          isSelected
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-elevated)]/50'
                        }`}
                      >
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTeamId(team.id)}
                            className="flex w-full min-w-0 items-center gap-2 text-left"
                          >
                            <TeamLogo teamId={team.id} shortName={team.shortName} size="sm" />
                            <CountryFlag code={team.countryCode} size="xs" decorative />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-[var(--text-primary)]">
                                {team.name}
                              </span>
                              <span
                                translate="no"
                                className="font-num block truncate text-[11px] text-[var(--text-muted)]"
                              >
                                {team.id}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td translate="no" className="font-num px-2.5 py-2 text-[var(--text-secondary)]">
                          {team.shortName}
                        </td>
                        <td translate="no" className="font-num px-2.5 py-2 text-[var(--text-secondary)]">
                          {team.region}
                        </td>
                        <td className="font-num whitespace-nowrap px-2.5 py-2 text-[var(--text-secondary)]">
                          {minYear}-{maxYear}
                        </td>
                        <td className="font-num px-2.5 py-2 text-right text-[var(--text-primary)]">
                          {team.snapshots.length}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {activeTeam ? (
            <section
              aria-label="战队与快照编辑"
              className="space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamLogo teamId={activeTeam.id} shortName={activeTeam.shortName} size="md" />
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-[var(--text-primary)] [text-wrap:balance]">
                      {activeTeam.name}
                    </h3>
                    <p translate="no" className="font-num truncate text-[11px] text-[var(--text-muted)]">
                      {activeTeam.id} · {activeTeam.region} · {activeTeam.countryCode}
                    </p>
                  </div>
                </div>
                <ConfirmDeleteButton
                  key={`del_team_${activeTeam.id}`}
                  compact
                  onConfirm={() => handleDeleteTeam(activeTeam.id)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="team-id" className={LABEL_CLS}>
                    战队 ID
                  </label>
                  <input
                    id="team-id"
                    type="text"
                    name="team_id"
                    autoComplete="off"
                    spellCheck={false}
                    value={activeTeam.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      patchTeam(activeTeam.id, (t) => ({ ...t, id: nextId }));
                      setSelectedTeamId(nextId);
                    }}
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="team-name" className={LABEL_CLS}>
                    战队全称
                  </label>
                  <input
                    id="team-name"
                    type="text"
                    name="team_name"
                    autoComplete="off"
                    value={activeTeam.name}
                    onChange={(e) =>
                      patchTeam(activeTeam.id, (t) => ({ ...t, name: e.target.value }))
                    }
                    className={`${INPUT_CLS} mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="team-short" className={LABEL_CLS}>
                    缩写 (2-4 位)
                  </label>
                  <input
                    id="team-short"
                    type="text"
                    name="team_shortName"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={4}
                    value={activeTeam.shortName}
                    onChange={(e) =>
                      patchTeam(activeTeam.id, (t) => ({
                        ...t,
                        shortName: e.target.value.toUpperCase(),
                      }))
                    }
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div>
                  <label htmlFor="team-region" className={LABEL_CLS}>
                    赛区
                  </label>
                  <select
                    id="team-region"
                    name="team_region"
                    value={activeTeam.region}
                    onChange={(e) =>
                      patchTeam(activeTeam.id, (t) => ({ ...t, region: e.target.value as Region }))
                    }
                    className={`${SELECT_CLS} font-num mt-1`}
                  >
                    {REGIONS_LIST.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="team-cc" className={LABEL_CLS}>
                    ISO 国家码
                  </label>
                  <input
                    id="team-cc"
                    type="text"
                    name="team_countryCode"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={2}
                    value={activeTeam.countryCode}
                    onChange={(e) =>
                      patchTeam(activeTeam.id, (t) => ({
                        ...t,
                        countryCode: e.target.value.toUpperCase(),
                      }))
                    }
                    className={`${INPUT_CLS} font-num mt-1`}
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      name="team_international"
                      checked={activeTeam.isInternational}
                      onChange={(e) =>
                        patchTeam(activeTeam.id, (t) => ({
                          ...t,
                          isInternational: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent-blue)]"
                    />
                    <span>跨语种国际纵队</span>
                  </label>
                </div>
              </div>

              {/* Snapshots List */}
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex items-center justify-between">
                  <span className={LABEL_CLS}>
                    年度阵容快照 ({activeTeam.snapshots.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchTeam(activeTeam.id, (t) => {
                        const last = t.snapshots[t.snapshots.length - 1];
                        const start = Math.min(2027, (last?.years[1] ?? 2023) + 1);
                        const nextSnap: TeamSnapshot = {
                          years: [start, 2027],
                          tier: last?.tier ?? 'B',
                          basePower: last?.basePower ?? 75,
                          permaban: last?.permaban ?? 'Vertigo',
                          strongMaps: last?.strongMaps ? [...last.strongMaps] : ['Mirage'],
                          coreRoster: last?.coreRoster
                            ? [...last.coreRoster]
                            : ['P1', 'P2', 'P3', 'P4', 'P5'],
                          tags: last?.tags ? [...last.tags] : ['常规阵容'],
                        };
                        return { ...t, snapshots: [...t.snapshots, nextSnap] };
                      })
                    }
                    className={`${BTN_SECONDARY_CLS} h-7 px-2 text-[11px]`}
                  >
                    + 新增快照
                  </button>
                </div>

                <div className="space-y-2.5">
                  {activeTeam.snapshots.map((snap, sIdx) => {
                    const patchSnap = (updater: (s: TeamSnapshot) => TeamSnapshot) => {
                      patchTeam(activeTeam.id, (t) => ({
                        ...t,
                        snapshots: t.snapshots.map((item, idx) => (idx === sIdx ? updater(item) : item)),
                      }));
                    };

                    return (
                      <div
                        key={`snap_${sIdx}`}
                        className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-num text-[12px] font-semibold text-[var(--text-primary)]">
                            快照 #{sIdx + 1} · {snap.years[0]}-{snap.years[1]}
                          </span>
                          <ConfirmDeleteButton
                            key={`del_snap_${activeTeam.id}_${sIdx}`}
                            compact
                            disabled={activeTeam.snapshots.length <= 1}
                            onConfirm={() =>
                              patchTeam(activeTeam.id, (t) => ({
                                ...t,
                                snapshots: t.snapshots.filter((_, idx) => idx !== sIdx),
                              }))
                            }
                          />
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          <div>
                            <label htmlFor={`s-${sIdx}-y0`} className={LABEL_CLS}>
                              起始年
                            </label>
                            <input
                              id={`s-${sIdx}-y0`}
                              type="number"
                              name={`snap_${sIdx}_y0`}
                              min={2014}
                              max={2027}
                              value={snap.years[0]}
                              onChange={(e) =>
                                patchSnap((s) => ({
                                  ...s,
                                  years: [Number(e.target.value) || 2014, s.years[1]],
                                }))
                              }
                              className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                            />
                          </div>
                          <div>
                            <label htmlFor={`s-${sIdx}-y1`} className={LABEL_CLS}>
                              结束年
                            </label>
                            <input
                              id={`s-${sIdx}-y1`}
                              type="number"
                              name={`snap_${sIdx}_y1`}
                              min={2014}
                              max={2027}
                              value={snap.years[1]}
                              onChange={(e) =>
                                patchSnap((s) => ({
                                  ...s,
                                  years: [s.years[0], Number(e.target.value) || 2027],
                                }))
                              }
                              className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                            />
                          </div>
                          <div>
                            <label htmlFor={`s-${sIdx}-tier`} className={LABEL_CLS}>
                              档位
                            </label>
                            <select
                              id={`s-${sIdx}-tier`}
                              name={`snap_${sIdx}_tier`}
                              value={snap.tier}
                              onChange={(e) =>
                                patchSnap((s) => ({ ...s, tier: e.target.value as TeamTier }))
                              }
                              className={`${SELECT_CLS} font-num mt-1 h-7 px-1.5`}
                            >
                              {TEAM_TIERS.map((tier) => (
                                <option key={tier} value={tier}>
                                  {tier}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`s-${sIdx}-pwr`} className={LABEL_CLS}>
                              战力
                            </label>
                            <input
                              id={`s-${sIdx}-pwr`}
                              type="number"
                              name={`snap_${sIdx}_power`}
                              min={0}
                              max={100}
                              value={snap.basePower}
                              onChange={(e) =>
                                patchSnap((s) => ({
                                  ...s,
                                  basePower: Number(e.target.value) || 0,
                                }))
                              }
                              className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label htmlFor={`s-${sIdx}-ban`} className={LABEL_CLS}>
                              永 Ban 图
                            </label>
                            <input
                              id={`s-${sIdx}-ban`}
                              type="text"
                              name={`snap_${sIdx}_permaban`}
                              autoComplete="off"
                              spellCheck={false}
                              value={snap.permaban}
                              onChange={(e) =>
                                patchSnap((s) => ({ ...s, permaban: e.target.value }))
                              }
                              className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                            />
                          </div>
                          <div>
                            <label htmlFor={`s-${sIdx}-strong`} className={LABEL_CLS}>
                              强图 (逗号分隔)
                            </label>
                            <input
                              id={`s-${sIdx}-strong`}
                              type="text"
                              name={`snap_${sIdx}_strongMaps`}
                              autoComplete="off"
                              spellCheck={false}
                              value={snap.strongMaps.join(', ')}
                              onChange={(e) =>
                                patchSnap((s) => ({
                                  ...s,
                                  strongMaps: splitCommaList(e.target.value),
                                }))
                              }
                              className={`${INPUT_CLS} font-num mt-1 h-7 px-2`}
                            />
                          </div>
                        </div>

                        <div>
                          <span className={LABEL_CLS}>5 人首发阵容 (coreRoster)</span>
                          <div className="mt-1 grid grid-cols-5 gap-1">
                            {Array.from({ length: 5 }, (_, rIdx) => (
                              <input
                                key={rIdx}
                                type="text"
                                name={`snap_${sIdx}_roster_${rIdx}`}
                                aria-label={`快照 ${sIdx + 1} 选手 ${rIdx + 1}`}
                                autoComplete="off"
                                spellCheck={false}
                                value={snap.coreRoster[rIdx] ?? ''}
                                onChange={(e) =>
                                  patchSnap((s) => {
                                    const nextRoster = [...s.coreRoster];
                                    nextRoster[rIdx] = e.target.value;
                                    return { ...s, coreRoster: nextRoster };
                                  })
                                }
                                className={`${INPUT_CLS} font-num h-7 px-1.5 text-[11px]`}
                              />
                            ))}
                          </div>
                        </div>

                        <div>
                          <label htmlFor={`s-${sIdx}-tags`} className={LABEL_CLS}>
                            战队标签 (逗号分隔)
                          </label>
                          <input
                            id={`s-${sIdx}-tags`}
                            type="text"
                            name={`snap_${sIdx}_tags`}
                            autoComplete="off"
                            value={snap.tags.join(', ')}
                            onChange={(e) =>
                              patchSnap((s) => ({ ...s, tags: splitCommaList(e.target.value) }))
                            }
                            className={`${INPUT_CLS} mt-1 h-7 px-2`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
