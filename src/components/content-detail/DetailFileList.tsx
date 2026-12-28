import { useMemo, useState, forwardRef } from 'react';
import { FolderOpen } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import type { ContentDetailFile, ContentDetailProgress } from '../../types/ui';
import { applyFileListView, DEFAULT_FILE_SORT, type FileSortState } from '../../utils/fileListSort';
import { cn } from '../../lib/utils';
import { DetailFileListRow } from './DetailFileListRow';
import { FILE_ROW_HEIGHT, fileRowLabel, listBox } from './fileRowMeta';
import { DetailFileListToolbar } from './DetailFileListToolbar';
import { DetailArchiveEntryPanel } from './DetailArchiveEntryPanel';

interface DetailFileListProps {
  /** ダウンロード URL の組み立てに使う。バリアント表示中はそのバリアントの id */
  contentId: number;
  files: ContentDetailFile[];
  progress: ContentDetailProgress[];
  contentTypeId: string;
}

/** アーカイブかどうかは拡張子で判る。中身を取りに行かなくても一覧は描ける */
function isArchiveFileName(fileName: string | null): boolean {
  if (!fileName) return false;
  return /\.(cbz|zip)$/i.test(fileName);
}

const TIMED_TYPES = new Set(['video', 'audio']);
const AUDIO_TYPES = new Set(['audio', 'voice']);

/**
 * List は**モジュールレベルの定数**（`useMemo` で作り直すと再マウントで測定がリセットされる。
 * `contents/ContentList.tsx` に同じ理由のコメントがある）。**padding は付けない** —
 * Virtuoso が inline style で paddingTop/Bottom を書くため衝突する。
 */
const List = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function FileList(props, ref) {
    return <div ref={ref} {...props} />;
  }
);

const COMPONENTS = { List };

/**
 * 作品のファイル一覧（docs/design_system.md §7.7）。
 *
 * **全件を DOM に積まない。** 248ファイル × 各128エントリを展開していた頃は
 * 約29万要素になり、行ごとの `useContentDownload` でフックが約3.2万個生成されていた。
 * 仮想スクロール + 行高 44px 固定 + 中身はドリルダウン + 絞り込みと並べ替えの4点で解く。
 *
 * **カードで囲わない（§7.7.2）。** タブの中身は全部ページの地の上に置く。
 * スクロールする範囲は箱の縁ではなく行の罫線と上下の境界線で示す。
 * 「ファイルリスト」という見出しも持たない — タブのラベルが既に同じことを言っている。
 */
export function DetailFileList({ contentId, files, progress, contentTypeId }: DetailFileListProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<FileSortState>(DEFAULT_FILE_SORT);
  const [openedIndex, setOpenedIndex] = useState<number | null>(null);

  const safeFiles = useMemo(() => files ?? [], [files]);
  const safeProgress = progress ?? [];
  const isTimed = TIMED_TYPES.has(contentTypeId);
  const isAudio = AUDIO_TYPES.has(contentTypeId);
  const progressMap = new Map(safeProgress.map((p) => [p.fileIndex, p]));

  const shown = useMemo(
    () => applyFileListView(safeFiles, { query, sort, labelOf: (f) => fileRowLabel(f, isAudio) }),
    [safeFiles, query, sort, isAudio]
  );

  const opened =
    openedIndex == null ? null : (safeFiles.find((f) => f.fileIndex === openedIndex) ?? null);

  if (opened) {
    return (
      <DetailArchiveEntryPanel
        contentId={contentId}
        file={opened}
        progress={progressMap.get(opened.fileIndex)}
        onBack={() => setOpenedIndex(null)}
      />
    );
  }

  if (safeFiles.length === 0) {
    return (
      <div className='flex flex-col items-center gap-2 py-12 text-center'>
        <FolderOpen className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm text-muted-foreground'>ファイルがありません</p>
      </div>
    );
  }

  const box = listBox(shown.length);

  return (
    <div>
      <DetailFileListToolbar
        query={query}
        onQueryChange={setQuery}
        sort={sort}
        onSortChange={setSort}
        shown={shown.length}
        total={safeFiles.length}
      />
      {shown.length === 0 ? (
        <p className='py-12 text-center text-sm text-muted-foreground'>
          一致するファイルがありません
        </p>
      ) : (
        <div
          data-testid='file-list-box'
          // 上限に達していない間は最後の行の罫線が下端になるので、下の境界線を足さない
          className={cn('border-t border-border', box.isCapped && 'border-b')}
          style={{ height: box.height }}
        >
          <Virtuoso
            data={shown}
            style={{ height: '100%' }}
            components={COMPONENTS}
            fixedItemHeight={FILE_ROW_HEIGHT}
            itemContent={(_i, file) => (
              <DetailFileListRow
                contentId={contentId}
                file={file}
                progress={progressMap.get(file.fileIndex)}
                isTimed={isTimed}
                isAudio={isAudio}
                onDrillDown={
                  isArchiveFileName(file.fileName)
                    ? () => setOpenedIndex(file.fileIndex)
                    : undefined
                }
              />
            )}
          />
        </div>
      )}
    </div>
  );
}
