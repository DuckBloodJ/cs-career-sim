import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CT_ROLES, T_ROLES } from '../data';
import { playLaunchConfirm, playMechanicalTick, playReelLock } from '../utils/sound';
import {
  ATTRIBUTE_META,
  GAME_VERSION_LABELS,
  INVITE_RULE_LABELS,
  type DestinyRollPreview,
} from './setupHelpers';

interface DestinyRouletteProps {
  preview: DestinyRollPreview;
  muted: boolean;
  onComplete: (seed: number) => void;
}

interface ReelRowSpec {
  id: string;
  label: string;
  decoys: string[];
  finalText: string;
  accent?: 'gold' | 'blue' | 'default';
}

const ROW_HEIGHT = 34;
const STEP_STAGGER_MS = 220;
const SPIN_DURATION_MS = 520;
const FINAL_HOLD_MS = 680;

export function DestinyRoulette({ preview, muted, onComplete }: DestinyRouletteProps) {
  const shouldReduceMotion = useReducedMotion();
  const [lockedIndex, setLockedIndex] = useState<number>(shouldReduceMotion ? 6 : 0);
  const completedRef = useRef(false);
  const mutedRef = useRef(muted);
  const onCompleteRef = useRef(onComplete);
  mutedRef.current = muted;
  onCompleteRef.current = onComplete;

  const reels = useMemo<ReelRowSpec[]>(() => {
    const tLabel =
      T_ROLES.find((r) => r.id === preview.player.tRole)?.displayName ?? preview.player.tRole;
    const ctLabel =
      CT_ROLES.find((r) => r.id === preview.player.ctRole)?.displayName ?? preview.player.ctRole;

    const attrSummary = ATTRIBUTE_META.map(
      (meta) => `${meta.code} ${(preview.player.attributes[meta.key] / 10).toFixed(1)}`,
    ).join('  ');

    const talentSummary = preview.talents.map((t) => `[${t.rarity}] ${t.name}`).join(' / ');
    const hasSsr = preview.talents.some((t) => t.rarity === 'SSR');

    return [
      {
        id: 'id',
        label: '游戏 ID',
        decoys: ['kaze99', 'zorix', 'm1ran', 'vexel', 'danik'],
        finalText: preview.player.id,
        accent: 'blue',
      },
      {
        id: 'country',
        label: '国籍 / 赛区',
        decoys: ['[DK] 丹麦 · 欧洲', '[RU] 俄罗斯 · 独联体', '[CN] 中国 · 亚洲 / 亚太', '[BR] 巴西 · 美洲', '[FR] 法国 · 欧洲'],
        finalText: `[${preview.player.countryCode}] ${preview.countryName} · ${preview.regionName}`,
      },
      {
        id: 'roles',
        label: '攻防位置 / 指挥',
        decoys: [
          'T: 突破手 / CT: 明星协防位',
          'T: 进攻主狙 / CT: 防守主狙',
          'T: 自由人 / CT: 主防锚点',
          'T: 补枪明星位 / CT: 补防辅助 · IGL',
          'T: 进攻道具辅助 / CT: 主防锚点',
        ],
        finalText: `T: ${tLabel} / CT: ${ctLabel}${preview.player.isIGL ? ' · 兼任指挥 IGL' : ''}`,
      },
      {
        id: 'era',
        label: '出道年代 / 首发战队',
        decoys: [
          '2015 · CS:GO · 自由时代',
          '2018 · CS:GO · 自由时代',
          '2021 · CS:GO · 席位制时代',
          '2023 · CS2 · 席位制时代',
          '2025 · CS2 · VRS 开放时代',
        ],
        finalText: `${preview.player.debutYear} · ${GAME_VERSION_LABELS[preview.gameVersion]} · ${preview.teamName} (${INVITE_RULE_LABELS[preview.inviteRule].split(' ')[0]})`,
        accent: 'gold',
      },
      {
        id: 'talents',
        label: '开局天赋 (3)',
        decoys: [
          '[R] 跑图狂魔 / [N] 纯枪男 / [R] 手枪局先生',
          '[SR] 战术大师 / [N] 红温体质 / [R] 大器晚成',
          '[SSR] 大场馆战神 / [R] 万小时苦练 / [N] 自带节奏',
          '[SR] 大心脏 / [R] 线上战神 / [N] 恋家体质',
          '[SR] 亚秒级直觉 / [R] 数据刷子 / [N] 沉默杀手',
        ],
        finalText: talentSummary,
        accent: hasSsr ? 'gold' : 'default',
      },
      {
        id: 'attrs',
        label: '初始六维 (1-10)',
        decoys: [
          'AIM 6.2  SNS 5.8  CLT 5.4  UTL 5.6  COM 5.5  MNT 5.9',
          'AIM 6.8  SNS 5.4  CLT 6.1  UTL 5.2  COM 5.3  MNT 5.6',
          'AIM 5.6  SNS 6.5  CLT 5.8  UTL 6.3  COM 6.2  MNT 5.7',
          'AIM 6.5  SNS 6.0  CLT 6.0  UTL 5.5  COM 5.4  MNT 6.0',
          'AIM 5.9  SNS 5.9  CLT 5.7  UTL 6.1  COM 6.0  MNT 5.8',
        ],
        finalText: attrSummary,
      },
    ];
  }, [preview]);

  const finishNow = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    playLaunchConfirm(mutedRef.current);
    onCompleteRef.current(preview.seed);
  };

  useEffect(() => {
    completedRef.current = false;
    const timers: number[] = [];

    const completeIfPending = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      playLaunchConfirm(mutedRef.current);
      onCompleteRef.current(preview.seed);
    };

    if (shouldReduceMotion) {
      setLockedIndex(reels.length);
      timers.push(window.setTimeout(completeIfPending, 550));
      return () => {
        for (const t of timers) window.clearTimeout(t);
      };
    }

    setLockedIndex(0);

    for (let tick = 0; tick < 5; tick += 1) {
      timers.push(
        window.setTimeout(() => {
          playMechanicalTick(mutedRef.current);
        }, 90 + tick * 120),
      );
    }

    for (let idx = 0; idx < reels.length; idx += 1) {
      const lockTime = idx * STEP_STAGGER_MS + SPIN_DURATION_MS;
      timers.push(
        window.setTimeout(() => {
          setLockedIndex(idx + 1);
          playReelLock(mutedRef.current);
        }, lockTime),
      );
    }

    const totalMs = (reels.length - 1) * STEP_STAGGER_MS + SPIN_DURATION_MS + FINAL_HOLD_MS;
    timers.push(window.setTimeout(completeIfPending, totalMs));

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [preview.seed, reels.length, shouldReduceMotion]);

  const allLocked = lockedIndex >= reels.length;

  return (
    <div
      className="border border-[var(--border-strong)] bg-[var(--bg-base)]"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
        <div className="flex items-center gap-2">
          <span
            translate="no"
            className="font-num border border-[var(--accent-gold)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]"
          >
            DESTINY ROLL
          </span>
          <span className="text-[12px] font-medium text-[var(--text-primary)]">
            {allLocked ? '命格锁定，正在进入职业赛场…' : '正在依次抽取开局档案…'}
          </span>
        </div>
        <button
          type="button"
          onClick={finishNow}
          className="border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-[transform,background-color,border-color] duration-150 hover:border-[var(--accent-blue)] hover:bg-[var(--bg-elevated)] active:scale-[0.97]"
        >
          跳过动画并直接开局
        </button>
      </div>

      <div className="divide-y divide-[var(--border-subtle)]">
        {reels.map((reel, idx) => {
          const isLocked = idx < lockedIndex;
          const items = [...reel.decoys, reel.finalText];
          const targetOffset = -(items.length - 1) * ROW_HEIGHT;

          const valueColorClass =
            isLocked && reel.accent === 'gold'
              ? 'text-[var(--accent-gold)]'
              : isLocked && reel.accent === 'blue'
                ? 'text-[var(--text-primary)]'
                : isLocked
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]';

          return (
            <div
              key={reel.id}
              className="grid grid-cols-[116px_minmax(0,1fr)_52px] items-center gap-2 px-3 py-1.5 sm:grid-cols-[140px_minmax(0,1fr)_56px]"
            >
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                {reel.label}
              </span>

              <div
                style={{ height: `${ROW_HEIGHT}px` }}
                className={`relative overflow-hidden border px-2.5 transition-[border-color,background-color] duration-150 ${
                  isLocked
                    ? reel.accent === 'gold'
                      ? 'border-[var(--accent-gold)] bg-[var(--bg-panel)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-panel)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                }`}
              >
                {shouldReduceMotion ? (
                  <div
                    style={{ height: `${ROW_HEIGHT}px` }}
                    className={`font-num flex items-center truncate text-[12px] font-semibold ${valueColorClass}`}
                  >
                    {reel.finalText}
                  </div>
                ) : (
                  <motion.div
                    initial={{ transform: 'translateY(0px)' }}
                    animate={{ transform: `translateY(${targetOffset}px)` }}
                    transition={{
                      duration: SPIN_DURATION_MS / 1000,
                      delay: (idx * STEP_STAGGER_MS) / 1000,
                      ease: [0.16, 1.04, 0.3, 1],
                    }}
                  >
                    {items.map((text, itemIdx) => (
                      <div
                        key={`${reel.id}_${itemIdx}`}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        className={`font-num flex items-center truncate text-[12px] ${
                          itemIdx === items.length - 1
                            ? `font-semibold ${valueColorClass}`
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {text}
                      </div>
                    ))}
                  </motion.div>
                )}
              </div>

              <span
                className={`font-num text-right text-[11px] font-medium ${
                  isLocked ? 'text-[var(--accent-green)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {isLocked ? 'LOCK' : 'ROLL'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
