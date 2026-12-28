import { Grid3x3, LayoutGrid } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CatalogWorksLayout } from '@/utils/catalogWorksLayoutStore';

interface Props {
  value: CatalogWorksLayout;
  onChange: (next: CatalogWorksLayout) => void;
}

const OPTIONS: { layout: CatalogWorksLayout; label: string; Icon: typeof LayoutGrid }[] = [
  { layout: 'card', label: 'カード表示', Icon: LayoutGrid },
  { layout: 'gallery', label: 'ギャラリー表示', Icon: Grid3x3 }
];

/** 詳細ページ（クリエイター / パブリッシャー / シリーズ / タグ）の作品一覧の カード⇄ギャラリー切替トグル */
export function WorksLayoutToggle({ value, onChange }: Props) {
  return (
    <div className='flex items-center rounded-lg border border-border bg-card p-0.5'>
      {OPTIONS.map(({ layout, label, Icon }) => (
        <button
          key={layout}
          type='button'
          aria-label={label}
          title={label}
          aria-pressed={value === layout}
          onClick={() => {
            if (value !== layout) onChange(layout);
          }}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-sm transition-colors',
            value === layout
              ? 'bg-primary-soft text-primary'
              : 'text-muted-foreground hover:bg-accent'
          )}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}
