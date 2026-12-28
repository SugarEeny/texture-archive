import { useCallback, useMemo, useState } from 'react';
import type { DownloadTarget } from '../utils/downloadTargets';
import {
  buildSelectionParam,
  countSelectedFiles,
  type DownloadSelectionState
} from '../utils/downloadSelection';

export type TargetCheckState = 'all' | 'partial' | 'none';

interface UseDownloadSelectionReturn {
  selectedCount: number;
  /** 選択ぶんの合計バイト数。サイズ不明のファイルは含まれない */
  totalBytes: number;
  /** サイズ不明のファイルが選択に含まれるか。合計が実際より小さい旨の断りに使う */
  hasUnknownSize: boolean;
  canStart: boolean;
  /** `items` クエリの値 */
  selectionParam: string;
  checkStateOf: (contentId: number) => TargetCheckState;
  /** その対象で選択されている件数。partial のとき「1/3件」と出すのに使う */
  selectedCountOf: (contentId: number) => number;
  isFileChecked: (contentId: number, fileIndex: number) => boolean;
  toggleTarget: (contentId: number) => void;
  toggleFile: (contentId: number, fileIndex: number) => void;
}

function selectAll(targets: DownloadTarget[]): DownloadSelectionState {
  return new Map(targets.map((t) => [t.contentId, new Set(t.files.map((f) => f.fileIndex))]));
}

/**
 * ダウンロードモーダルの選択状態。
 *
 * 既定は全選択。「作品まるごと落とす」が主な用途で、外すのは例外的な操作のため。
 */
export function useDownloadSelection(targets: DownloadTarget[]): UseDownloadSelectionReturn {
  const [state, setState] = useState<DownloadSelectionState>(() => selectAll(targets));
  // 対象が差し替わったら（別作品のモーダルを開いた等）選択を作り直す
  const [seenTargets, setSeenTargets] = useState(targets);
  if (seenTargets !== targets) {
    setSeenTargets(targets);
    setState(selectAll(targets));
  }

  const totals = useMemo(
    () => new Map(targets.map((t) => [t.contentId, t.files.length])),
    [targets]
  );

  const toggleTarget = useCallback(
    (contentId: number) => {
      setState((prev) => {
        const next = new Map(prev);
        const target = targets.find((t) => t.contentId === contentId);
        const current = prev.get(contentId);
        const isAllOn = !!target && current?.size === target.files.length;
        next.set(
          contentId,
          isAllOn || !target ? new Set() : new Set(target.files.map((f) => f.fileIndex))
        );
        return next;
      });
    },
    [targets]
  );

  const toggleFile = useCallback((contentId: number, fileIndex: number) => {
    setState((prev) => {
      const next = new Map(prev);
      const indexes = new Set(prev.get(contentId) ?? []);
      if (indexes.has(fileIndex)) indexes.delete(fileIndex);
      else indexes.add(fileIndex);
      next.set(contentId, indexes);
      return next;
    });
  }, []);

  const checkStateOf = useCallback(
    (contentId: number): TargetCheckState => {
      const selected = state.get(contentId)?.size ?? 0;
      if (selected === 0) return 'none';
      return selected === totals.get(contentId) ? 'all' : 'partial';
    },
    [state, totals]
  );

  const selectedCountOf = useCallback(
    (contentId: number) => state.get(contentId)?.size ?? 0,
    [state]
  );

  const isFileChecked = useCallback(
    (contentId: number, fileIndex: number) => !!state.get(contentId)?.has(fileIndex),
    [state]
  );

  const { totalBytes, hasUnknownSize } = useMemo(() => {
    let bytes = 0;
    let unknown = false;
    for (const target of targets) {
      const indexes = state.get(target.contentId);
      if (!indexes?.size) continue;
      for (const file of target.files) {
        if (!indexes.has(file.fileIndex)) continue;
        if (file.fileSize == null) unknown = true;
        else bytes += file.fileSize;
      }
    }
    return { totalBytes: bytes, hasUnknownSize: unknown };
  }, [targets, state]);

  const selectedCount = countSelectedFiles(state);

  return {
    selectedCount,
    totalBytes,
    hasUnknownSize,
    canStart: selectedCount > 0,
    selectionParam: buildSelectionParam(state, totals),
    checkStateOf,
    selectedCountOf,
    isFileChecked,
    toggleTarget,
    toggleFile
  };
}
