import { useState } from 'react';
import { ChevronRight, File as FileIcon, Music, Video, type LucideIcon } from 'lucide-react';
import { useLocalMediaUrl } from '../../hooks/articleDrafts/useLocalMediaUrl';
import type { PendingRefSource } from './pendingRefPreviewContext';

/** 一度に見せる枚数。超えた分は「ほか N 枚」で開く */
export const INSERT_FOLD_LIMIT = 15;

export type InsertRowKind = 'audio' | 'video' | 'file';

export interface InsertTileData {
  key: string;
  label: string;
  /** 絵の無いタイルに出す短い文字（PDF の `p.3` など）。無ければ label */
  shortLabel?: string;
  snippet: string;
  /** 手元のファイルのサムネイル元。無ければ（row も無ければ）PDF のページ等の名前のタイル */
  thumb?: { file: File; entryName?: string };
  /** 束の画像など、既に URL があるとき */
  src?: string;
  /** 絵を出せないファイル（音声・動画・その他）は格子でなく種類ごとの行にまとめる */
  row?: InsertRowKind;
}

/**
 * 挿入元のタイル 1 枚（正方形・5 列・左下に番号）。押すとカーソル位置へ 1 行挿入。
 * 高さは幅で決まるので content-visibility の見込み高さは目安（auto で一度描けば実寸を覚える）
 */
export function InsertTile({
  tile,
  number,
  onPick,
  disabled
}: {
  tile: InsertTileData;
  /** 左下に出す番号（区画の中の並び順、1 始まり） */
  number?: number;
  onPick: (snippet: string) => void;
  disabled?: boolean;
}) {
  const source: PendingRefSource | null = tile.thumb
    ? { kind: 'image', displayName: tile.label, ...tile.thumb }
    : null;
  const local = useLocalMediaUrl(source);
  const src = tile.src ?? local.url;
  const handleClick = () => onPick(tile.snippet);
  return (
    <button
      type='button'
      aria-label={tile.label}
      title={tile.label}
      disabled={disabled}
      onClick={handleClick}
      className='relative rounded-sm border border-border bg-background p-0.5 transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50 [content-visibility:auto] [contain-intrinsic-size:auto_56px]'
    >
      {src ? (
        <img
          src={src}
          alt=''
          decoding='async'
          className='aspect-square w-full rounded-sm object-contain'
        />
      ) : (
        <span className='flex aspect-square w-full flex-col items-center justify-center gap-0.5 text-muted-foreground'>
          <FileIcon className='size-4' aria-hidden='true' />
          <span className='w-full truncate px-0.5 text-center text-[11px]'>
            {tile.shortLabel ?? tile.label}
          </span>
        </span>
      )}
      {number !== undefined && (
        <span className='absolute bottom-1 left-1 rounded-sm bg-background/80 px-1 text-[10px] font-medium leading-4 text-foreground'>
          {number}
        </span>
      )}
    </button>
  );
}

/** 「ほか 画像 9 枚」の数え方。絵のあるタイルだけなら画像、PDF のページ等ならページ */
function foldNoun(tiles: readonly InsertTileData[]): string {
  return tiles.every((t) => t.thumb || t.src) ? '画像' : 'ページ';
}

/** 先頭 15 枚 + 「ほか 画像 N 枚」の折り畳み（ 5 列・gap 4px・行は区切り線 + 右向き矢印） */
function FoldedTiles({
  tiles,
  onPick,
  disabled
}: {
  tiles: readonly InsertTileData[];
  onPick: (snippet: string) => void;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? tiles : tiles.slice(0, INSERT_FOLD_LIMIT);
  const rest = tiles.length - shown.length;
  const handleExpand = () => setExpanded(true);
  return (
    <div className='flex flex-col'>
      <div className='grid grid-cols-5 gap-1'>
        {shown.map((t, i) => (
          <InsertTile key={t.key} tile={t} number={i + 1} onPick={onPick} disabled={disabled} />
        ))}
      </div>
      {rest > 0 && (
        <button
          type='button'
          onClick={handleExpand}
          className='mt-2 flex h-11 items-center border-t border-border text-xs text-muted-foreground transition-colors hover:text-foreground'
        >
          ほか {foldNoun(tiles)} {rest} 枚
          <ChevronRight className='ml-auto size-4' aria-hidden='true' />
        </button>
      )}
    </div>
  );
}

const ROW_KINDS: Record<InsertRowKind, { Icon: LucideIcon; noun: string; unit: string }> = {
  audio: { Icon: Music, noun: '音声', unit: '本' },
  video: { Icon: Video, noun: '動画', unit: '本' },
  file: { Icon: FileIcon, noun: 'ファイル', unit: '件' }
};

/** 「音声 3 本 · 未アップロード ›」の行。開くとファイル名の行（44px・1 行で切る）が並ぶ */
function FileRowsGroup({
  kind,
  rows,
  pending,
  defaultOpen,
  onPick,
  disabled
}: {
  kind: InsertRowKind;
  rows: readonly InsertTileData[];
  pending: boolean;
  defaultOpen: boolean;
  onPick: (snippet: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { Icon, noun, unit } = ROW_KINDS[kind];
  const handleToggle = () => setOpen((v) => !v);
  return (
    <div className='flex flex-col border-t border-border'>
      <button
        type='button'
        aria-expanded={open}
        onClick={handleToggle}
        className='flex h-11 items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground'
      >
        <Icon className='size-4 shrink-0' aria-hidden='true' />
        {noun} {rows.length} {unit}
        {pending ? ' · 未アップロード' : ''}
        <ChevronRight
          className={`ml-auto size-4 transition-transform ${open ? 'rotate-90' : ''}`}
          aria-hidden='true'
        />
      </button>
      {open &&
        rows.map((r) => (
          <FileRow key={r.key} row={r} Icon={Icon} onPick={onPick} disabled={disabled} />
        ))}
    </div>
  );
}

function FileRow({
  row,
  Icon,
  onPick,
  disabled
}: {
  row: InsertTileData;
  Icon: LucideIcon;
  onPick: (snippet: string) => void;
  disabled?: boolean;
}) {
  const handleClick = () => onPick(row.snippet);
  return (
    <button
      type='button'
      aria-label={row.label}
      title={row.label}
      disabled={disabled}
      onClick={handleClick}
      className='flex h-11 items-center gap-2 rounded-sm px-1 text-left text-sm transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
    >
      <Icon className='size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
      <span className='min-w-0 flex-1 truncate'>{row.label}</span>
    </button>
  );
}

const ROW_ORDER: InsertRowKind[] = ['audio', 'video', 'file'];

/**
 * 区画のタイル全体（案 B の左列）。絵を出せるものと PDF のページは 5 列の格子、
 * それ以外は種類ごとに 1 行にまとめる。格子が 1 枚も無い区画は行を最初から開いておく。
 * pending = 手元（アップロード前）のファイルの区画
 */
export function InsertTiles({
  tiles,
  onPick,
  disabled,
  pending
}: {
  tiles: readonly InsertTileData[];
  onPick: (snippet: string) => void;
  disabled?: boolean;
  pending?: boolean;
}) {
  const grid = tiles.filter((t) => !t.row);
  return (
    <div className='flex flex-col gap-2'>
      {grid.length > 0 && <FoldedTiles tiles={grid} onPick={onPick} disabled={disabled} />}
      {ROW_ORDER.map((kind) => {
        const rows = tiles.filter((t) => t.row === kind);
        return rows.length > 0 ? (
          <FileRowsGroup
            key={kind}
            kind={kind}
            rows={rows}
            pending={!!pending}
            defaultOpen={grid.length === 0}
            onPick={onPick}
            disabled={disabled}
          />
        ) : null;
      })}
    </div>
  );
}
