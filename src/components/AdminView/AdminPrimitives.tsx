import { useState } from 'react';
import {
  BTN_DANGER_CLS,
  BTN_SECONDARY_CLS,
  INPUT_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  parseEffectValue,
  splitCommaList,
  splitLineList,
} from './adminApi';

interface ConfirmDeleteButtonProps {
  label?: string;
  onConfirm: () => void;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Two-step inline confirmation for destructive actions (never deletes on first click).
 */
export function ConfirmDeleteButton({
  label = '删除',
  onConfirm,
  disabled = false,
  compact = false,
}: ConfirmDeleteButtonProps) {
  const [armed, setArmed] = useState(false);

  if (armed) {
    return (
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setArmed(false);
            onConfirm();
          }}
          className={`inline-flex items-center border border-[var(--accent-red)] bg-[var(--accent-red)] font-semibold text-white transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-[12px]'
          }`}
        >
          确认删除
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          className={`inline-flex items-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-[transform,color] duration-150 hover:text-[var(--text-primary)] active:scale-[0.98] ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2 text-[12px]'
          }`}
        >
          取消
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setArmed(true)}
      className={
        compact
          ? 'inline-flex h-7 shrink-0 items-center border border-[var(--accent-red)]/60 bg-[var(--bg-base)] px-2 text-[11px] font-medium text-[#e07070] transition-[transform,background-color] duration-150 hover:bg-[var(--accent-red)]/15 active:scale-[0.98] disabled:opacity-45'
          : BTN_DANGER_CLS
      }
    >
      {label}
    </button>
  );
}

interface TokenListInputProps {
  id: string;
  name: string;
  values: readonly string[];
  onChange: (next: string[]) => void;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  spellCheck?: boolean;
  className?: string;
}

/**
 * Keeps raw delimiter text while focused so trailing commas, spaces, and newlines
 * are not stripped mid-keystroke; normalizes on blur and resyncs on external edits.
 */
export function TokenListInput({
  id,
  name,
  values,
  onChange,
  multiline = false,
  rows = 2,
  placeholder,
  spellCheck = false,
  className,
}: TokenListInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const joined = values.join(multiline ? '\n' : ', ');
  const displayValue = draft ?? joined;

  const handleChange = (raw: string) => {
    setDraft(raw);
    onChange(multiline ? splitLineList(raw) : splitCommaList(raw));
  };

  if (multiline) {
    return (
      <textarea
        id={id}
        rows={rows}
        name={name}
        placeholder={placeholder}
        value={displayValue}
        onFocus={() => setDraft(joined)}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => setDraft(null)}
        className={className ?? TEXTAREA_CLS}
      />
    );
  }

  return (
    <input
      id={id}
      type="text"
      name={name}
      autoComplete="off"
      spellCheck={spellCheck}
      placeholder={placeholder}
      value={displayValue}
      onFocus={() => setDraft(joined)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={() => setDraft(null)}
      className={className ?? INPUT_CLS}
    />
  );
}

interface EffectsEditorProps {
  idPrefix: string;
  label?: string;
  effects: Record<string, number | boolean | string> | undefined;
  onChange: (next: Record<string, number | boolean | string>) => void;
}

export function EffectsEditor({
  idPrefix,
  label = '数值影响 (effects)',
  effects,
  onChange,
}: EffectsEditorProps) {
  const entries = Object.entries(effects ?? {});
  const [draftKey, setDraftKey] = useState('');
  const [draftVal, setDraftVal] = useState('');
  const [editingVal, setEditingVal] = useState<{ key: string; raw: string } | null>(null);

  const handleAdd = () => {
    const cleanKey = draftKey.trim();
    if (!cleanKey) return;
    onChange({
      ...(effects ?? {}),
      [cleanKey]: parseEffectValue(draftVal || '1'),
    });
    setDraftKey('');
    setDraftVal('');
  };

  const handleUpdateValue = (key: string, raw: string) => {
    setEditingVal({ key, raw });
    onChange({
      ...(effects ?? {}),
      [key]: parseEffectValue(raw),
    });
  };

  const handleRemove = (key: string) => {
    if (editingVal?.key === key) setEditingVal(null);
    const next = { ...(effects ?? {}) };
    delete next[key];
    onChange(next);
  };

  return (
    <div className="space-y-2 border border-[var(--border-subtle)] bg-[var(--bg-base)]/60 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className={LABEL_CLS}>{label}</span>
        <span className="font-num text-[11px] text-[var(--text-muted)]">{entries.length} 项</span>
      </div>

      {entries.length > 0 ? (
        <div className="space-y-1.5">
          {entries.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,1fr)_110px_auto] items-center gap-1.5">
              <span
                translate="no"
                className="font-num truncate border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
              >
                {k}
              </span>
              <input
                type="text"
                name={`${idPrefix}_eff_${k}`}
                aria-label={`${label} ${k} 数值`}
                autoComplete="off"
                spellCheck={false}
                value={editingVal?.key === k ? editingVal.raw : String(v)}
                onFocus={() => setEditingVal({ key: k, raw: String(v) })}
                onChange={(e) => handleUpdateValue(k, e.target.value)}
                onBlur={() => setEditingVal(null)}
                className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
              />
              <button
                type="button"
                aria-label={`移除 ${k}`}
                onClick={() => handleRemove(k)}
                className="h-7 border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-secondary)] transition-[color,border-color] duration-150 hover:border-[var(--accent-red)] hover:text-[#e07070]"
              >
                移除
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)]">暂无效果字段</p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-center gap-1.5 pt-1">
        <input
          type="text"
          name={`${idPrefix}_new_key`}
          aria-label="新增 effect 字段名"
          autoComplete="off"
          spellCheck={false}
          placeholder="如 aim / mentality / aura…"
          value={draftKey}
          onChange={(e) => setDraftKey(e.target.value)}
          className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
        />
        <input
          type="text"
          name={`${idPrefix}_new_val`}
          aria-label="新增 effect 字段值"
          autoComplete="off"
          spellCheck={false}
          placeholder="如 -2 / true…"
          value={draftVal}
          onChange={(e) => setDraftVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          className={`${INPUT_CLS} font-num h-7 px-2 text-[11px]`}
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={!draftKey.trim()}
          className={`${BTN_SECONDARY_CLS} h-7 px-2 text-[11px]`}
        >
          + 添加
        </button>
      </div>
    </div>
  );
}
