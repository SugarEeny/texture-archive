import { cn } from '@/lib/utils';
import type { CreatorKind, CreatorKindCounts } from '../../../utils/creators/creatorInboxFilter';

const CHIPS: ReadonlyArray<{ kind: CreatorKind; label: string }> = [
  { kind: 'payments', label: '決済' },
  { kind: 'plans', label: 'プラン' },
  { kind: 'profile', label: 'プロフィール' },
  { kind: 'unmatched', label: '未対応' }
];

interface Props {
  /** 種類ごとの人数（`countCreatorKinds`。プラットフォームと検索だけを効かせた母集団） */
  counts: CreatorKindCounts;
  /** 選んでいる種類。複数選べて、どれかが未処理の人を出す */
  selected: readonly CreatorKind[];
  onToggle: (kind: CreatorKind) => void;
  /** SP 用のタイトな版（padding 8 / gap 4）。既定は PC の幅 */
  compact?: boolean;
}

/**
 * 「未処理の種類」の絞り込みチップ（決済 / プラン / プロフィール / 未対応）。それぞれに人数を出す。
 * 選択中は面（`bg-primary-soft`）と主色の文字だけで示す。
 */
export function CreatorKindChips({ counts, selected, onToggle, compact = false }: Props) {
  return (
    <div
      role='group'
      aria-label='未処理の種類'
      className={cn('flex flex-nowrap', compact ? 'gap-1' : 'gap-2')}
    >
      {CHIPS.map(({ kind, label }) => {
        const on = selected.includes(kind);
        return (
          <button
            key={kind}
            type='button'
            aria-pressed={on}
            onClick={() => onToggle(kind)}
            className={cn(
              'inline-flex h-7 items-center whitespace-nowrap rounded-full text-xs font-medium outline-none',
              compact ? 'gap-1 px-2' : 'gap-1.5 px-3',
              on ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground hover:bg-accent'
            )}
          >
            {label}
            <span className='font-semibold tabular-nums'>{counts[kind]}</span>
          </button>
        );
      })}
    </div>
  );
}
