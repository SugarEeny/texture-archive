import { forwardRef, memo, useEffect, useMemo, useRef } from 'react';
import type { HTMLAttributes, KeyboardEvent } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import { ArrowLeft, Search } from 'lucide-react';
import { Input } from '../ui/input';
import { useVideoThumbnailOffset } from '../../hooks/viewer/useVideoThumbnailOffset';
import { localArchiveContentKey } from './buildPickerRows';
import { FILE_LIST_ROW_HEIGHT, FileListRow } from './FileListRow';
import { isCurrentRow } from './isCurrentRow';
import type { CurrentThumbnail, PickerArchiveRow, PickerRow } from './pickerTypes';

export interface FileListPaneActions {
  onSelect: (key: string) => void;
  onEnter: (key: string) => void;
  onExit: () => void;
  onQuery: (value: string) => void;
  onDoubleClick: (row: PickerRow) => void;
  onRemove: (row: PickerRow) => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

interface Props {
  rows: PickerRow[];
  /** いま入っている書庫の行。null は最上位 */
  container: PickerArchiveRow | null;
  query: string;
  selectedKey: string | null;
  current?: CurrentThumbnail;
  slotId: string;
  previewUrls?: Map<string, string>;
  markLocalAsNew?: boolean;
  /** 削除ボタンを出せる（onRemoveLocalFile がある）か */
  removable: boolean;
  /** 参照安定にすること（行を memo しているため） */
  actions: FileListPaneActions;
}

interface RowContext extends Omit<Props, 'rows' | 'container' | 'query' | 'slotId'> {
  slotId: string;
  videoOffsetMs: number;
}

/** List は**モジュールレベルの定数**（作り直すと Virtuoso が再マウントして測定がリセットされる）。padding は付けない */
const List = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function PickerList(props, ref) {
    return <div ref={ref} role='listbox' aria-label='ファイル一覧' {...props} />;
  }
);
const COMPONENTS = { List };

function renderRow(_index: number, row: PickerRow, ctx: RowContext) {
  const local =
    row.kind === 'local-file' || row.kind === 'local-archive' || row.kind === 'local-entry';
  return (
    <FileListRow
      row={row}
      selected={row.key === ctx.selectedKey}
      current={isCurrentRow(row, ctx.current)}
      isNew={!!ctx.markLocalAsNew && local}
      removable={ctx.removable}
      previewUrl={
        row.kind === 'local-file'
          ? ctx.previewUrls?.get(localArchiveContentKey(ctx.slotId, row.file))
          : undefined
      }
      videoOffsetMs={ctx.videoOffsetMs}
      onSelect={ctx.actions.onSelect}
      onEnter={ctx.actions.onEnter}
      onDoubleClick={ctx.actions.onDoubleClick}
      onRemove={ctx.actions.onRemove}
    />
  );
}

/** 書庫の中の見出し（DetailArchiveEntryPanel と同形: ‹ 戻る / 書庫名 / 件数） */
function ContainerHeader({
  container,
  count,
  onExit
}: {
  container: PickerArchiveRow;
  count: number;
  onExit: () => void;
}) {
  return (
    <div className='flex items-center gap-2 px-1'>
      <button
        type='button'
        onClick={onExit}
        className='flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
      >
        <ArrowLeft className='size-4' aria-hidden />
        戻る
      </button>
      <span className='min-w-0 grow truncate text-sm font-semibold' title={container.name}>
        {container.name}
      </span>
      <span className='shrink-0 text-[11px] text-muted-foreground tabular-nums'>{count} 件</span>
    </div>
  );
}

/** ファイル一覧モーダルの左列。絞り込み欄・書庫の中の見出し・行 44px 固定の仮想化リスト・SP の注記 */
export const FileListPane = memo(function FileListPane(props: Props) {
  const { rows, container, query, selectedKey, actions } = props;
  const { current, slotId, previewUrls, markLocalAsNew, removable } = props;
  const { offsetMs } = useVideoThumbnailOffset();
  const virtuoso = useRef<VirtuosoHandle>(null);

  const ctx = useMemo<RowContext>(
    () => ({
      selectedKey,
      current,
      slotId,
      previewUrls,
      markLocalAsNew,
      removable,
      actions,
      videoOffsetMs: offsetMs
    }),
    [selectedKey, current, slotId, previewUrls, markLocalAsNew, removable, actions, offsetMs]
  );

  // 上下キーで選択が動いたら、その行が見える位置へ寄せる
  useEffect(() => {
    const index = rows.findIndex((r) => r.key === selectedKey);
    if (index >= 0) virtuoso.current?.scrollIntoView({ index });
  }, [selectedKey, rows]);

  return (
    <div
      className='flex h-full min-h-0 flex-col gap-2 px-2 pt-3 pb-2'
      onKeyDown={actions.onKeyDown}
    >
      <div className='relative mx-1'>
        <Search className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
        <Input
          value={query}
          onChange={(e) => actions.onQuery(e.target.value)}
          placeholder='ファイル名で絞り込み'
          aria-label='ファイル名で絞り込み'
          className='rounded-lg pl-9'
        />
      </div>
      {container && (
        <ContainerHeader container={container} count={rows.length} onExit={actions.onExit} />
      )}
      <div className='min-h-0 grow'>
        {rows.length === 0 ? (
          <p className='py-12 text-center text-sm text-muted-foreground'>
            {query.trim() ? '一致するファイルがありません' : 'ファイルがありません'}
          </p>
        ) : (
          <Virtuoso
            ref={virtuoso}
            data={rows}
            context={ctx}
            style={{ height: '100%' }}
            components={COMPONENTS}
            fixedItemHeight={FILE_LIST_ROW_HEIGHT}
            computeItemKey={(_i, row) => row.key}
            itemContent={renderRow}
          />
        )}
      </div>
      <p className='px-2 text-[11px] text-muted-foreground sm:hidden'>行をタップでプレビュー</p>
    </div>
  );
});
