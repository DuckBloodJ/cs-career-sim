import { ACHIEVEMENTS } from '../data';
import { useMetaStore } from '../store';
import type { WorldlineStatsState } from './useWorldlineStats';

const WORLDLINE_ACHIEVEMENTS = ACHIEVEMENTS.filter((ach) => ach.scope === 'worldline');
const NUMBER_FMT = new Intl.NumberFormat('zh-CN');

interface WorldlineStatsPanelProps {
  stats: WorldlineStatsState;
  compact?: boolean;
}

export function WorldlineStatsContent({ stats, compact = false }: WorldlineStatsPanelProps) {
  const unlockedIds = useMetaStore((s) => s.unlockedAchievementIds);
  const hallOfFameCount = useMetaStore((s) => s.hallOfFame.length);
  const unlockedSet = new Set(unlockedIds);
  const localWorldlineUnlocked = WORLDLINE_ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;

  const isOnline = stats.status === 'online' && stats.data !== null;
  const totalCareers = isOnline ? stats.data!.totalCareers : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            WORLDLINE TELEMETRY
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {stats.status === 'loading'
              ? '正在同步全服世界线数据…'
              : isOnline
                ? '已连接匿名全服统计节点'
                : '全服统计暂离线，单机模拟不受影响'}
          </p>
        </div>
        <span
          className={`font-num shrink-0 border px-1.5 py-0.5 text-[11px] font-medium ${
            isOnline
              ? 'border-[var(--accent-green)] text-[var(--accent-green)]'
              : stats.status === 'loading'
                ? 'border-[var(--accent-blue)] text-[var(--accent-blue)]'
                : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
          }`}
        >
          {stats.status === 'loading' ? 'SYNC' : isOnline ? 'LIVE' : 'OFFLINE'}
        </span>
      </div>

      {/* Key metrics summary row */}
      <dl className="grid grid-cols-2 gap-px border border-[var(--border-subtle)] bg-[var(--border-subtle)]">
        <div className="bg-[var(--bg-base)] px-3 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">全服已推演生涯</dt>
          <dd className="font-num mt-0.5 text-[20px] font-semibold text-[var(--text-primary)]">
            {totalCareers !== null ? NUMBER_FMT.format(totalCareers) : '--'}
          </dd>
        </div>
        <div className="bg-[var(--bg-base)] px-3 py-2">
          <dt className="text-[11px] text-[var(--text-secondary)]">本地世界线解锁</dt>
          <dd className="font-num mt-0.5 text-[20px] font-semibold text-[var(--accent-gold)]">
            {localWorldlineUnlocked}/{WORLDLINE_ACHIEVEMENTS.length}
          </dd>
        </div>
      </dl>

      {!isOnline && stats.status === 'offline' ? (
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
          当前未检测到在线统计接口，下方展示本地存档解锁进度（名人堂已收录{' '}
          <span className="font-num text-[var(--text-primary)]">{hallOfFameCount}</span> 份档案）。
        </div>
      ) : null}

      {/* Two-column KV list of worldline achievements */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-base)]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
          <span>世界线节点</span>
          <span className="font-num">{isOnline ? '全服达成 / 比例' : '本地状态'}</span>
        </div>
        <ul className="divide-y divide-[var(--border-subtle)]">
          {WORLDLINE_ACHIEVEMENTS.map((ach) => {
            const count = isOnline ? (stats.data!.achievements[ach.id] ?? 0) : null;
            const pct =
              count !== null && totalCareers && totalCareers > 0
                ? ((count / totalCareers) * 100).toFixed(1)
                : null;
            const localUnlocked = unlockedSet.has(ach.id);

            return (
              <li
                key={ach.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate text-[12px] font-medium ${
                        localUnlocked ? 'text-[var(--accent-gold)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {ach.name}
                    </span>
                  </div>
                  {!compact ? (
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{ach.desc}</p>
                  ) : null}
                </div>
                <div className="font-num shrink-0 text-right text-[11px]">
                  {isOnline && count !== null ? (
                    <div className="text-[var(--text-primary)]">
                      <span>{NUMBER_FMT.format(count)}</span>
                      <span className="ml-1.5 text-[var(--text-secondary)]">
                        {pct !== null ? `${pct}%` : '0.0%'}
                      </span>
                    </div>
                  ) : (
                    <span
                      className={
                        localUnlocked
                          ? 'border border-[var(--accent-gold)] px-1.5 py-0.5 text-[var(--accent-gold)]'
                          : 'text-[var(--text-secondary)]'
                      }
                    >
                      {localUnlocked ? '已达成' : '未解锁'}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
