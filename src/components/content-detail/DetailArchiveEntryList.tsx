import { forwardRef } from 'react';
import { Virtuoso } from 'react-virtuoso';
import type { ArchiveEntry } from '../../types/ui';
import { formatSize } from '../../utils/fileUtils';
import { cn } from '../../lib/utils';

/** 行の高さ。fixedItemHeight に渡すので、行側の style と必ず一致させる */
export const ENTRY_ROW_HEIGHT = 44;

interface Props {
  entries: ArchiveEntry[];
  /** 1 始まりの読了位置。null なら進捗なし */
  currentPosition: number | null;
  isFinished: boolean;
}

/**
 * List / Item は**モジュールレベルの定数**にする。`useMemo` で作り直すと
 * Virtuoso が List を再マウントして測定がリセットされる
 * （`contents/ContentList.tsx` に同じ理由のコメントがある）。
 * **List に padding を付けない** — Virtuoso が inline style で paddingTop/Bottom を書くため衝突する。
 */
const List = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function EntryList(props, ref) {
    return <div ref={ref} {...props} />;
  }
);

const COMPONENTS = { List };

/**
 * アーカイブの中身。**親のファイル一覧には混ぜない**（§7.7-3）。
 *
 * 128エントリ × 248ファイルを親へ展開していた頃は DOM が約29万要素になり、
 * 行ごとに `useContentDownload` が呼ばれてフックが約3.2万個生成されていた。
 *
 * 「ここまで読んだ」を**行の間に挟まない**。挟むとその行だけ背が伸びて
 * `fixedItemHeight` が使えなくなる。読了位置はパネルの見出しが数で伝え、
 * ここでは未読を薄く落とすのと、**開いた瞬間に続きの位置へ飛ばす**ことで表す。
 */
export function DetailArchiveEntryList({ entries, currentPosition, isFinished }: Props) {
  const showUnread = currentPosition != null && !isFinished;
  // 1 始まりの位置を 0 始まりの index に直し、画面の中央へ置く
  const initialIndex = showUnread
    ? Math.max(0, Math.min(entries.length - 1, currentPosition - 1))
    : 0;

  return (
    <Virtuoso
      data={entries}
      style={{ height: '100%' }}
      components={COMPONENTS}
      fixedItemHeight={ENTRY_ROW_HEIGHT}
      initialTopMostItemIndex={{ index: initialIndex, align: 'center' }}
      itemContent={(index, entry) => (
        <div
          data-testid='archive-entry'
          className={cn(
            'flex items-center gap-3 border-b border-border px-3',
            showUnread && index >= currentPosition && 'opacity-45'
          )}
          style={{ height: ENTRY_ROW_HEIGHT }}
        >
          <span className='w-8 shrink-0 text-center text-[11px] font-bold text-muted-foreground tabular-nums'>
            {index + 1}
          </span>
          <span className='grow truncate text-sm' title={entry.name}>
            {entry.name}
          </span>
          <span className='shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums'>
            {formatSize(entry.size)}
          </span>
        </div>
      )}
    />
  );
}
