import { LayoutGrid, List } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PeopleViewMode } from '@/utils/peopleViewStore';

interface Props {
  value: PeopleViewMode;
  onChange: (mode: PeopleViewMode) => void;
}

const OPTIONS: { mode: PeopleViewMode; label: string; Icon: typeof List }[] = [
  { mode: 'list', label: 'リスト表示', Icon: List },
  { mode: 'card', label: 'カード表示', Icon: LayoutGrid }
];

/** クリエイター / パブリッシャー一覧のカード⇄リスト切替トグル */
export function PeopleViewToggle({ value, onChange }: Props) {
  return (
    <div className='flex items-center rounded-lg border border-border bg-card p-0.5'>
      {OPTIONS.map(({ mode, label, Icon }) => (
        <button
          key={mode}
          type='button'
          aria-label={label}
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-sm transition-colors',
            value === mode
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
