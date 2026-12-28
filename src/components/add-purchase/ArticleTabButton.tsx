import { cn } from '@/lib/utils';

/**
 * スロットのタブ列の末尾に並ぶ「記事」タブ。件数は素の数字でなく丸バッジ
 * （ラベルと同じ字面で並ぶと「記事 1」が作品名にも見える）。選択中は面 + 文字色の対
 */
export function ArticleTabButton({
  count,
  active,
  onSelect
}: {
  count: number;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type='button'
      role='tab'
      aria-selected={active}
      aria-label='記事'
      onClick={onSelect}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-3 py-1.5 text-sm transition-colors',
        active
          ? 'bg-primary-soft text-primary'
          : 'text-muted-foreground hover:text-foreground hover:bg-accent'
      )}
    >
      記事
      <span
        className={cn(
          'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px]',
          active ? 'bg-card text-primary' : 'bg-muted text-muted-foreground'
        )}
      >
        {count}
      </span>
    </button>
  );
}
