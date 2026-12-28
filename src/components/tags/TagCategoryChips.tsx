import { cn } from '@/lib/utils';
import type { TagCategoryFilter } from '@/hooks/useTagListControls';

interface Props {
  categories: { id: number; name: string }[];
  /** カテゴリ別のタグ数（キー null = 未分類） */
  counts: Map<number | null, number>;
  total: number;
  value: TagCategoryFilter;
  onChange: (value: TagCategoryFilter) => void;
}

function Chip({
  label,
  count,
  active,
  onClick
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors',
        active
          ? 'border-transparent bg-primary-soft text-primary'
          : 'border-border bg-card text-muted-foreground hover:bg-accent'
      )}
    >
      {label}
      <span className='text-xs tabular-nums opacity-70'>{count}</span>
    </button>
  );
}

/**
 * 「すべて / 各カテゴリ / 未分類」の絞り込みチップ（件数付き）。件数 0 のカテゴリは出さない
 * （/tags には作品のあるタグしか出ないので、選んでも空になるだけ）。
 * SP は 1 行の横スクロールで、右端のフェードが「続きがある」ことを示す。
 */
export function TagCategoryChips({ categories, counts, total, value, onChange }: Props) {
  const uncategorized = counts.get(null) ?? 0;
  return (
    <div className='relative shrink-0'>
      <div
        data-testid='tag-category-chips-scroll'
        className='flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap'
      >
        <Chip
          label='すべて'
          count={total}
          active={value === undefined}
          onClick={() => onChange(undefined)}
        />
        {categories
          .filter((c) => (counts.get(c.id) ?? 0) > 0)
          .map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              count={counts.get(c.id) ?? 0}
              active={value === c.id}
              onClick={() => onChange(c.id)}
            />
          ))}
        {uncategorized > 0 && (
          <Chip
            label='未分類'
            count={uncategorized}
            active={value === null}
            onClick={() => onChange(null)}
          />
        )}
      </div>
      <div
        aria-hidden
        className='pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent sm:hidden'
      />
    </div>
  );
}
