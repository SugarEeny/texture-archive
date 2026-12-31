import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface TabChipProps {
  label: string;
  /** タブ見出しに添える件数。省略すると丸バッジを描かない */
  count?: number;
  /** 件数の後ろに添えるもの（「12,345 文字」・警告アイコンなど）。読み上げではタブ名に含まれる */
  trailing?: ReactNode;
  active: boolean;
  onSelect: () => void;
  id?: string;
  controls?: string;
  /** 押せない（0 件の種類など）。薄く表示し、選択もフォーカスもできない */
  disabled?: boolean;
}

/**
 * タブの見出しチップ（docs/design_system.md §7.7.1）。
 *
 * 選択中は面 `bg-primary-soft` + 文字色 `text-primary`（§6 の「選択中」そのもの）。
 * 件数は素の数字ではなく丸バッジで添える — ラベルと同じ字面で並ぶと「記事 1」が
 * 作品名にも見えるため。バッジの塗りは既存 `DetailTabsShell` の TabButton に合わせ、
 * 選択中は `bg-primary`、非選択は `bg-muted` にする。
 */
export function TabChip({
  label,
  count,
  trailing,
  active,
  onSelect,
  id,
  controls,
  disabled
}: TabChipProps) {
  return (
    <button
      type='button'
      role='tab'
      id={id}
      aria-controls={controls}
      aria-selected={active}
      onClick={onSelect}
      disabled={disabled}
      className={cn(
        'flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40',
        active
          ? 'bg-primary-soft text-primary'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
      )}
    >
      {label}
      {count != null && (
        <span
          className={cn(
            'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium leading-none tabular-nums',
            active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
          )}
        >
          {count.toLocaleString()}
        </span>
      )}
      {trailing}
    </button>
  );
}
