import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { isImageFile } from '../../utils/fileUtils';
import { buildPickerRows, isArchiveRow } from './buildPickerRows';
import { initPickerState, pickerReducer, type PickerAction, type PickerState } from './pickerState';
import type { CurrentThumbnail, PickerRow, PickerSource, ThumbnailChoice } from './pickerTypes';
import {
  canPick,
  isCurrent,
  resolveThumbnailChoice,
  type ThumbnailContext,
  type ThumbnailSubject
} from './resolveThumbnailChoice';
import { useEntryPreview } from './useEntryPreview';

interface UseFilePickerParams {
  isOpen: boolean;
  source: PickerSource;
  current?: CurrentThumbnail;
  initialSelectedFile?: File;
  onPick?: (choice: ThumbnailChoice) => void;
  onRemoveLocalFile?: (fileIndex: number) => void;
  onClose: () => void;
}

type Action = PickerAction | { type: 'reset'; state: PickerState };

const reducer = (state: PickerState, action: Action): PickerState =>
  action.type === 'reset' ? action.state : pickerReducer(state, action);

/** 行 → サムネイルにする対象。書庫の行は null */
function subjectOfRow(row: PickerRow, blob?: Blob | null): ThumbnailSubject | null {
  switch (row.kind) {
    case 'local-file':
      return { kind: 'file', file: row.file };
    case 'local-entry':
      return {
        kind: 'entry',
        archiveFile: row.archiveFile,
        entryName: row.entry.name,
        entrySize: row.entry.size,
        pdfPage: row.entry.pdfPage,
        blob: blob ?? undefined
      };
    case 'server-page':
      return {
        kind: 'serverPage',
        contentId: row.contentId,
        page: row.page,
        entryName: row.entryName
      };
    case 'server-video':
      return { kind: 'serverVideo', contentId: row.contentId, fileIndex: row.fileIndex };
    default:
      return null;
  }
}

/** ダブルクリックで即設定してよい行（動画・音声は再生位置 / カバーが要るのでプレビューで設定する） */
const isInstantRow = (row: PickerRow) =>
  row.kind === 'server-page' ||
  row.kind === 'local-entry' ||
  (row.kind === 'local-file' && isImageFile(row.name));

/** 見えている行に無い選択行（書庫を出た後など）を全書庫から探す */
function findHiddenRow(source: PickerSource, key: string): PickerRow | null {
  for (const top of buildPickerRows(source, null, '')) {
    if (!isArchiveRow(top)) continue;
    const hit = buildPickerRows(source, top.key, '').find((r) => r.key === key);
    if (hit) return hit;
  }
  return null;
}

/**
 * 責務: ファイル一覧モーダルの状態と操作（選択・書庫の出入り・絞り込み・キー操作・設定・削除）をまとめる。
 * 利用元: FileListModal
 * 依存: pickerReducer / buildPickerRows / resolveThumbnailChoice / useEntryPreview
 * 注意: 返す操作は参照安定（行・一覧を memo するため）。isOpen が false→true で状態を初期化する。
 *       動画プレビューの <video> は UI 側が videoRef を付けて描画し、再生操作は usePreviewVideoTransport で行う
 *       （ここは設定時に currentTime / 要素を読むだけ）。ダブルクリックで即設定するのは画像・エントリ・
 *       サーバーページだけ（動画・音声は選択のみ）。設定後は onClose を呼ぶ。作った object URL は revoke しない
 *       （保存時に読み直すため）。
 */
export function useFilePicker(params: UseFilePickerParams) {
  const { isOpen, source, current, initialSelectedFile } = params;
  const [state, dispatch] = useReducer(reducer, undefined, () =>
    initPickerState(source, initialSelectedFile)
  );
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) dispatch({ type: 'reset', state: initPickerState(source, initialSelectedFile) });
  }

  const videoRef = useRef<HTMLVideoElement | null>(null);
  /** 動画プレビューが再生記述子の fps を書き込む（設定時に ms をフレーム先頭へそろえる） */
  const videoFpsRef = useRef<number | null>(null);
  const latest = useRef({ ...params, source });
  useEffect(() => {
    latest.current = { ...params, source };
  });

  const rows = useMemo(
    () => buildPickerRows(source, state.containerKey, state.query),
    [source, state.containerKey, state.query]
  );
  const selectedRow = useMemo(() => {
    if (state.selectedKey == null) return null;
    return (
      rows.find((r) => r.key === state.selectedKey) ?? findHiddenRow(source, state.selectedKey)
    );
  }, [rows, source, state.selectedKey]);

  const rowSubject = useMemo(() => (selectedRow ? subjectOfRow(selectedRow) : null), [selectedRow]);
  const entryPreview = useEntryPreview(isOpen ? rowSubject : null);
  const subject = useMemo(
    () => (selectedRow ? subjectOfRow(selectedRow, entryPreview.blob) : null),
    [selectedRow, entryPreview.blob]
  );

  const finish = useCallback(async (target: ThumbnailSubject, ctx: ThumbnailContext) => {
    const choice = await resolveThumbnailChoice(target, ctx);
    if (!choice) return false;
    latest.current.onPick?.(choice);
    latest.current.onClose();
    return true;
  }, []);

  /** 選択中のものをサムネイルにして閉じる。作れなければ false */
  const pick = useCallback(
    async (extra?: Pick<ThumbnailContext, 'detachCover'>) => {
      if (!subject) return false;
      const video = videoRef.current;
      return finish(subject, {
        video,
        currentTimeSec: video?.currentTime,
        fps: videoFpsRef.current,
        detachCover: extra?.detachCover
      });
    },
    [subject, finish]
  );

  const selectRow = useCallback((key: string) => dispatch({ type: 'select', key }), []);
  /** SP: 行をタップしてプレビューへ移る */
  const openPreview = useCallback((key: string) => {
    dispatch({ type: 'select', key });
    dispatch({ type: 'showPreview' });
  }, []);
  /** PC: ダブルクリック。即設定できる行だけ設定して閉じ、他は選択のみ */
  const pickRow = useCallback(
    (row: PickerRow) => {
      dispatch({ type: 'select', key: row.key });
      const target = subjectOfRow(row);
      if (!target || !isInstantRow(row) || !canPick(target).ok) return;
      void finish(target, {});
    },
    [finish]
  );
  const enterArchive = useCallback((key: string) => dispatch({ type: 'enter', key }), []);
  const exitArchive = useCallback(() => dispatch({ type: 'exit' }), []);
  const setQuery = useCallback((value: string) => dispatch({ type: 'query', value }), []);
  const showList = useCallback(() => dispatch({ type: 'showList' }), []);
  const showPreview = useCallback(() => dispatch({ type: 'showPreview' }), []);

  const removeRow = useCallback((row: PickerRow) => {
    const { source: src, onRemoveLocalFile } = latest.current;
    if (!onRemoveLocalFile || (row.kind !== 'local-file' && row.kind !== 'local-archive')) return;
    const index = src.localFiles.indexOf(row.file);
    if (index >= 0) onRemoveLocalFile(index);
  }, []);

  /** 一覧のキー操作: 上下で pickable な行を渡る */
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      dispatch({ type: 'move', direction: e.key === 'ArrowDown' ? 'down' : 'up', rows });
    },
    [rows]
  );

  const pickability = subject ? canPick(subject) : null;
  return {
    state,
    rows,
    selectedRow,
    subject,
    entryPreview,
    videoRef,
    videoFpsRef,
    /** 設定できるか。できなければ reason をフッターに出す */
    pickability,
    isCurrentSelected: subject ? isCurrent(subject, current) : false,
    pick,
    selectRow,
    openPreview,
    pickRow,
    enterArchive,
    exitArchive,
    setQuery,
    showList,
    showPreview,
    removeRow,
    handleKeyDown
  };
}
