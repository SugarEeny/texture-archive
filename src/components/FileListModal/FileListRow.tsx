import { memo, type MouseEvent } from 'react';
import { Check, ChevronRight, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatSize } from '../../utils/fileUtils';
import { isArchiveRow } from './buildPickerRows';
import { FileListRowThumb } from './FileListRowThumb';
import type { PickerRow } from './pickerTypes';

/** 行の高さ。Virtuoso の fixedItemHeight と必ず一致させる */
export const FILE_LIST_ROW_HEIGHT = 44;

interface Props {
  row: PickerRow;
  selected: boolean;
  /** いま設定されているサムネイルか */
  current: boolean;
  /** 手元の行に「新規」を付けるか */
  isNew: boolean;
  /** 削除ボタンを出せるか（onRemoveLocalFile がある時）。実際に出るのは選択行だけ */
  removable: boolean;
  previewUrl?: string;
  videoOffsetMs: number;
  /** クリック / タップ。書庫の行は中へ入る（onEnter） */
  onSelect: (key: string) => void;
  onEnter: (key: string) => void;
  onDoubleClick: (row: PickerRow) => void;
  onRemove: (row: PickerRow) => void;
}

function secondLine(row: PickerRow): string {
  const size = row.size != null ? formatSize(row.size) : '';
  const count =
    row.kind === 'server-archive'
      ? row.entryCount
      : row.kind === 'local-archive'
        ? row.entryCount
        : null;
  return [count != null ? `${count} ページ` : '', size].filter(Boolean).join(' · ');
}

/** ファイル一覧の 1 行（44px 固定・32px サムネ + 名前 + 2 行目）。選択は bg-primary-soft だけで示す */
/** 消せるのは手元のファイル（と手元の書庫）だけ。サーバー側の行や書庫の中のエントリは消せない */
const isLocalRemovable = (row: PickerRow) =>
  row.kind === 'local-file' || row.kind === 'local-archive';

export const FileListRow = memo(function FileListRow({
  row,
  selected,
  current,
  isNew,
  removable,
  previewUrl,
  videoOffsetMs,
  onSelect,
  onEnter,
  onDoubleClick,
  onRemove
}: Props) {
  const archive = isArchiveRow(row);
  const meta = secondLine(row);
  const handleClick = () => (archive ? onEnter(row.key) : onSelect(row.key));
  const handleRemove = (e: MouseEvent) => {
    e.stopPropagation();
    onRemove(row);
  };
  return (
    <div
      role='option'
      aria-selected={selected}
      data-testid='file-list-row'
      onClick={handleClick}
      onDoubleClick={() => onDoubleClick(row)}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-xl px-2',
        selected ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
      )}
      style={{ height: FILE_LIST_ROW_HEIGHT }}
    >
      <FileListRowThumb row={row} previewUrl={previewUrl} videoOffsetMs={videoOffsetMs} />
      <div className='min-w-0 grow'>
        <div className='truncate text-sm font-semibold' title={row.name}>
          {row.name}
        </div>
        <div
          className={cn(
            'flex items-center gap-1 truncate text-[11px] font-medium',
            selected ? 'text-primary' : 'text-muted-foreground'
          )}
        >
          {meta && <span>{meta}</span>}
          {isNew && <span>新規</span>}
          {current && (
            <>
              <Check className='size-3.5 shrink-0' aria-hidden />
              <span>現在のサムネイル</span>
            </>
          )}
        </div>
      </div>
      {selected && removable && isLocalRemovable(row) && (
        <button
          type='button'
          aria-label='削除'
          onClick={handleRemove}
          className='grid size-8 shrink-0 place-items-center rounded-full hover:bg-accent'
        >
          <Trash2 className='size-4' />
        </button>
      )}
      {archive && <ChevronRight className='size-4 shrink-0 text-muted-foreground' aria-hidden />}
    </div>
  );
});
