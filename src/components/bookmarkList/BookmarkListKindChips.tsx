import { TabChip } from '../common/TabChip';
import {
  KIND_LABEL,
  type BookmarkListKind,
  type BookmarkListKindFilter,
  type KindCounts
} from './bookmarkListEntry';

const KINDS: BookmarkListKind[] = ['video', 'audio', 'image', 'document'];

interface Props {
  counts: KindCounts;
  value: BookmarkListKindFilter;
  onChange: (value: BookmarkListKindFilter) => void;
}

/**
 * 種類での絞り込みチップ（すべて / 動画 / 音声 / 画像 / 小説）。0 件の種類は無効表示。
 * 幅が足りないときは横スクロールし、右端をぼかして続きがあることを示す。
 */
export function BookmarkListKindChips({ counts, value, onChange }: Props) {
  return (
    <div
      role='tablist'
      aria-label='種類で絞り込む'
      className='no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]'
    >
      <TabChip
        label='すべて'
        count={counts.all}
        active={value === 'all'}
        onSelect={() => onChange('all')}
      />
      {KINDS.map((kind) => (
        <TabChip
          key={kind}
          label={KIND_LABEL[kind]}
          count={counts[kind]}
          active={value === kind}
          disabled={counts[kind] === 0}
          onSelect={() => onChange(kind)}
        />
      ))}
      {/* 最後のチップを右端のぼかしの外までスクロールできるようにする余白 */}
      <span aria-hidden className='w-4 shrink-0' />
    </div>
  );
}
