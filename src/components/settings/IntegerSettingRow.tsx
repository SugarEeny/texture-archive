import { useId, useState } from 'react';
import { Input } from '../ui/input';
import { cn } from '@/lib/utils';

interface IntegerSettingRowProps {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  /** 入力欄の右に出す単位（例: px） */
  unit?: string;
  /** true で入力を受け付けず、行を薄く表示する（親の設定が OFF のとき等） */
  disabled?: boolean;
  onCommit: (value: number) => void;
}

/**
 * 整数を編集する設定行。確定（blur / Enter）で保存し、整数でない・値域外の入力は
 * **保存せず元の表示へ戻して**エラーを出す（クランプしない。桁の打ち間違いを黙って丸めない。
 * ByteSizeRow と同じ方針）。
 *
 * 呼び出し側が `key={value}` を付ける前提: 保存成功・失敗で `value` が変わると行ごと作り直され、
 * `useState` の初期化で表示が追従する（prop 変化を effect で state に同期しない）。
 */
export function IntegerSettingRow({
  label,
  description,
  value,
  min,
  max,
  unit,
  disabled,
  onCommit
}: IntegerSettingRowProps) {
  const id = useId();
  const [draft, setDraft] = useState(() => String(value));
  const [invalid, setInvalid] = useState(false);

  function commit() {
    const trimmed = draft.trim();
    const next = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (Number.isNaN(next) || next < min || next > max) {
      setInvalid(true);
      setDraft(String(value));
      return;
    }
    setInvalid(false);
    if (next !== value) onCommit(next);
    setDraft(String(next));
  }

  return (
    <div
      data-setting={label}
      className={cn('space-y-1 rounded-xl border border-border p-4', disabled && 'opacity-50')}
    >
      <div className='flex items-center justify-between gap-4'>
        <div className='min-w-0 space-y-0.5'>
          <label htmlFor={id} className='text-sm font-medium'>
            {label}
          </label>
          {description && <p className='text-xs text-muted-foreground'>{description}</p>}
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Input
            id={id}
            type='text'
            inputMode='numeric'
            value={draft}
            onChange={(e) => {
              setInvalid(false);
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={commit}
            aria-label={label}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            className='w-20 text-right'
          />
          {unit && <span className='text-sm text-muted-foreground'>{unit}</span>}
        </div>
      </div>
      {invalid && (
        <p className='text-xs text-destructive'>
          {min}〜{max} の整数を入力してください（保存していません）
        </p>
      )}
    </div>
  );
}
