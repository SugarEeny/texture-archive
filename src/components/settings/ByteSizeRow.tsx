import { useId, useState } from 'react';
import { Input } from '../ui/input';
// 値域はサーバーのスキーマと同じものを読む（写すと片方だけ変わる）
import {
  MIN_UPLOADS_BYTES as MIN_BYTES,
  MAX_UPLOADS_BYTES as MAX_BYTES
} from '../../../server/helpers/appSettings/schema';

const GB = 1024 * 1024 * 1024;

const formatGB = (bytes: number) => (bytes / GB).toFixed(1);

/** "50" "50.0" のような 1024進 GB 表記（整数部任意桁・小数1桁まで）だけを受け付ける */
const GB_PATTERN = /^\d+(\.\d)?$/;

interface ByteSizeRowProps {
  label: string;
  description: string;
  valueBytes: number;
  onCommit: (bytes: number) => void;
}

/**
 * バイト値を GB（1024進、小数1桁）で編集する数値行。確定（blur / Enter）で保存し、
 * 数値でない・値域外（1 MiB 未満 / 1 TiB 超）の入力は**保存せず元の表示へ戻す**
 * （ImageGapField のようなクランプはしない。上限・予備は桁を打ち間違えると実害が大きいため、
 * 黙って丸めるより「効かなかった」を明示する）。
 *
 * 呼び出し側が `key={valueBytes}` を付ける前提: 保存成功・失敗で
 * `valueBytes` が変わるとこの行ごと作り直され、`useState` の初期化で表示が追従する。
 * 「prop 変化を effect で state に同期」を避けるための構成（docs/lessons.md 系の教訓）。
 */
export function ByteSizeRow({ label, description, valueBytes, onCommit }: ByteSizeRowProps) {
  const id = useId();
  const [draft, setDraft] = useState(() => formatGB(valueBytes));
  const [invalid, setInvalid] = useState(false);

  function commit() {
    const trimmed = draft.trim();
    const bytes = GB_PATTERN.test(trimmed) ? Math.round(parseFloat(trimmed) * GB) : NaN;
    if (Number.isNaN(bytes) || bytes < MIN_BYTES || bytes > MAX_BYTES) {
      setInvalid(true);
      setDraft(formatGB(valueBytes));
      return;
    }
    setInvalid(false);
    if (bytes !== valueBytes) onCommit(bytes);
    setDraft(formatGB(bytes));
  }

  return (
    <div data-setting={label} className='space-y-1 rounded-xl border border-border p-4'>
      <div className='flex items-center justify-between gap-4'>
        <div className='min-w-0 space-y-0.5'>
          <label htmlFor={id} className='text-sm font-medium'>
            {label}
          </label>
          <p className='text-xs text-muted-foreground'>{description}</p>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Input
            id={id}
            type='text'
            inputMode='decimal'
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
            aria-invalid={invalid || undefined}
            className='w-20 text-right'
          />
          <span className='text-sm text-muted-foreground'>GB</span>
        </div>
      </div>
      {invalid && (
        <p className='text-xs text-destructive'>
          1 MiB〜1 TiB の範囲で数値を入力してください（保存していません）
        </p>
      )}
    </div>
  );
}
