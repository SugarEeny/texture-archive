import type { KeyboardEvent } from 'react';
import { cn } from '../../lib/utils';

interface Props {
  /** 打っている間は下書き、それ以外は現在位置の整形表示（usePreviewVideoTransport.seekText） */
  value: string;
  onChange: (value: string) => void;
  /** Enter で確定 */
  onCommit: () => void;
  /** Escape / フォーカスが外れたら下書きを捨てる */
  onCancel: () => void;
  disabled?: boolean;
  className?: string;
}

/** 再生位置の時刻入力（"90" は秒、"1:30.5" も可）。確定は Enter だけで、外れたら元の表示へ戻す */
export function SeekTimeInput({ value, onChange, onCommit, onCancel, disabled, className }: Props) {
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommit();
    } else if (e.key === 'Escape') {
      // モーダルごと閉じさせない（入力の取り消しだけ）
      e.stopPropagation();
      onCancel();
    }
  };
  return (
    <input
      type='text'
      inputMode='decimal'
      aria-label='再生位置'
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={onCancel}
      className={cn(
        'h-8 w-24 shrink-0 rounded-lg border border-border bg-background text-center text-sm font-medium tabular-nums outline-none',
        'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50',
        className
      )}
    />
  );
}
