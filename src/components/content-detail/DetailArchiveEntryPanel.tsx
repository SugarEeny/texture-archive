import { ArrowLeft } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import type { ContentDetailFile, ContentDetailProgress } from '../../types/ui';
import { useArchiveEntry } from '../../hooks/useArchiveEntry';
import { cn } from '../../lib/utils';
import { DetailArchiveEntryList, ENTRY_ROW_HEIGHT } from './DetailArchiveEntryList';
import { listBox } from './fileRowMeta';

interface Props {
  contentId: number;
  file: ContentDetailFile;
  progress: ContentDetailProgress | undefined;
  onBack: () => void;
}

/**
 * アーカイブの中身を見るパネル（ドリルダウン先。§7.7-3）。
 *
 * ここへ入ったときに初めてその1件を取りに行く。一覧を描くのに全アーカイブを
 * 開く必要はない（アーカイブかどうかは拡張子で分かる）。
 *
 * **戻る導線とファイル名の行は、ファイル一覧のツールバーと同じ位置に置く。**
 * ドリルダウンしても目の高さが変わらないので、行き来が「潜って戻る」1動作に見える。
 */
export function DetailArchiveEntryPanel({ contentId, file, progress, onBack }: Props) {
  const { entries, isLoading, error } = useArchiveEntry(contentId, file.fileIndex);
  const position = progress?.position ?? null;
  const isFinished = progress?.isFinished ?? false;
  const box = listBox(entries.length, ENTRY_ROW_HEIGHT);

  return (
    <div>
      <div className='flex items-center gap-2 py-2'>
        <button
          type='button'
          onClick={onBack}
          className='flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
        >
          <ArrowLeft className='size-4' />
          ファイル一覧へ
        </button>
        <span className='min-w-0 grow truncate text-sm font-semibold' title={file.fileName ?? ''}>
          {file.fileName}
        </span>
        {/* 読了位置は行の間ではなくここが数で伝える（行の高さを一様に保つため） */}
        {!isLoading && !error && entries.length > 0 && (
          <span className='shrink-0 text-[11px] text-muted-foreground tabular-nums'>
            {entries.length} ページ
            {position != null &&
              !isFinished &&
              `中 ${Math.min(position, entries.length)} ページまで読了`}
            {isFinished && '・読了'}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className='flex justify-center py-12'>
          <BrandSpinner size={20} label='読み込み中' className='text-muted-foreground' />
        </div>
      ) : error ? (
        <p className='py-12 text-center text-sm text-muted-foreground'>
          中身を読み込めませんでした
        </p>
      ) : entries.length === 0 ? (
        <p className='py-12 text-center text-sm text-muted-foreground'>中身がありません</p>
      ) : (
        <div
          data-testid='archive-entry-box'
          className={cn('border-t border-border', box.isCapped && 'border-b')}
          style={{ height: box.height }}
        >
          <DetailArchiveEntryList
            entries={entries}
            currentPosition={position}
            isFinished={isFinished}
          />
        </div>
      )}
    </div>
  );
}
