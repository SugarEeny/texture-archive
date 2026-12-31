import { useCallback, useMemo, useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { findCostumeCategory } from '@/utils/tagSplit';
import { useMasterTags } from '@/hooks/useMasterTags';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { api } from '@/services/api';
import type { TagCleanupOption } from '@/components/master/TagCleanupRow';
import {
  MAX_OPS_PER_REQUEST,
  buildCandidates,
  buildOps,
  collectCostumeNames,
  collectMissingNames,
  nameKey,
  totalTrashed,
  totalUsage,
  type CleanupRow,
  type CleanupTarget
} from './tagCleanupPlan';

/** 実行結果のサマリ。トーストが無いので1本の文にまとめてバナーへ出す */
interface CleanupResult {
  rowCount: number;
  moved: number;
  merged: number;
  created: number;
  skipped: number;
}

function buildResultMessage(r: CleanupResult): string {
  // moved だけ見せると「作品が減った」と誤解されるので merged と必ず並べる
  const parts = [`新しく増える付与 ${r.moved} 件`, `重複として統合 ${r.merged} 件`];
  if (r.created > 0) parts.push(`新規作成したタグ ${r.created} 件`);
  // サーバーが安全のため写像を落とした場合に黙って成功に見せない
  if (r.skipped > 0) parts.push(`スキップ ${r.skipped} 件`);
  return `${r.rowCount} 件のタグを整理しました（${parts.join(' / ')}）`;
}

/**
 * タグ棚卸し画面の状態。
 *
 * 持つ state は2本だけ: 選択行の `Set<number>` と、行ごとの編集後の分割先 `Map<number, ...>`。
 * 検出結果（`buildCandidates`）は `tags` からの派生なので state に落とさず、
 * 編集がある行だけ Map で上書きする（タグを取り直しても編集が消えない）。
 */
export function useTagCleanupState() {
  const { categories, tags, isLoading, refresh } = useMasterTags();
  const invalidateTagCaches = useTagCacheInvalidation();

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(new Set());
  const [edits, setEdits] = useState<ReadonlyMap<number, CleanupTarget[]>>(new Map());
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /** 括弧の検出はクライアント側で完結する（タグは全件取得済み） */
  const candidates = useMemo(() => buildCandidates(tags), [tags]);

  const rows: CleanupRow[] = useMemo(
    () => candidates.map((c) => ({ tag: c.tag, targets: edits.get(c.tag.id) ?? c.initialTargets })),
    [candidates, edits]
  );

  const visibleRows = useMemo(() => {
    const q = search.trim();
    return q === '' ? rows : rows.filter((r) => includesMatch(r.tag.name, q));
  }, [rows, search]);

  /** 選択は検索で絞っても保持する（絞り込みを変えながら積み上げられるように） */
  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(r.tag.id)),
    [rows, selectedIds]
  );

  /** 行の候補パネルへ配る既存タグ。`TagCleanupRow` の memo が効くよう参照を安定させる */
  const options: TagCleanupOption[] = useMemo(
    () => tags.map((t) => ({ id: t.id, name: t.name, primaryParentTitle: t.primaryParentTitle })),
    [tags]
  );

  const toggleRow = useCallback((tagId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(tagId)) next.add(tagId);
      return next;
    });
  }, []);

  const changeTargets = useCallback((tagId: number, next: CleanupTarget[]) => {
    setEdits((prev) => new Map(prev).set(tagId, next));
    // 分割先が空になった行は実行できないので選択から外す
    if (next.length === 0) {
      setSelectedIds((prev) => {
        if (!prev.has(tagId)) return prev;
        const nextIds = new Set(prev);
        nextIds.delete(tagId);
        return nextIds;
      });
    }
  }, []);

  /** 分割先が1つも無い行は写像を作れないので、全選択の対象からも外す */
  const selectableVisibleRows = useMemo(
    () => visibleRows.filter((r) => r.targets.length > 0),
    [visibleRows]
  );

  const allSelected =
    selectableVisibleRows.length > 0 &&
    selectableVisibleRows.every((r) => selectedIds.has(r.tag.id));

  const toggleAll = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const targetIds = selectableVisibleRows.map((r) => r.tag.id);
      const isAllSelected = targetIds.length > 0 && targetIds.every((id) => next.has(id));
      for (const id of targetIds) {
        if (isAllSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, [selectableVisibleRows]);

  const usageTotal = useMemo(() => totalUsage(selectedRows), [selectedRows]);
  const trashedTotal = useMemo(() => totalTrashed(selectedRows), [selectedRows]);
  const newTagCount = useMemo(() => collectMissingNames(selectedRows).length, [selectedRows]);
  /** 括弧の中から作るタグのカテゴリーと、その名前。カテゴリーが 1 つに決まらなければ null */
  const costume = useMemo(() => {
    const category = findCostumeCategory(categories);
    return category && { category, names: collectCostumeNames(selectedRows) };
  }, [categories, selectedRows]);
  const overLimit = selectedRows.length > MAX_OPS_PER_REQUEST;

  /**
   * 一括適用。**未存在の分割先を先に作り**、その id を使って写像を1リクエストで送る。
   *
   * タグの作成は直列に流す。並列にすると失敗時に「どこまで作られたか」が読めず、
   * 作成に失敗した時点で中断するという約束が守れない。
   * 作成済みのタグは残るが、「一部だけ統合された」状態を作るよりは安全
   *（remap 自体はサーバー側で1トランザクション = 全部成功か全部巻き戻し）。
   */
  const apply = useCallback(async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const targetRows = selectedRows;
      const missing = collectMissingNames(targetRows);
      const idByName = new Map<string, number>();
      for (const name of missing) {
        const categoryId = costume?.names.has(nameKey(name)) ? costume.category.id : null;
        const created = await api.createTag({ name, categoryId });
        idByName.set(nameKey(name), created.id);
      }

      const ops = buildOps(targetRows, idByName);
      if (ops.length === 0) {
        setError('適用できる分割先がありません');
        return;
      }
      const result = await api.applyTagRemap(ops);

      setMessage(
        buildResultMessage({
          rowCount: ops.length,
          moved: result.totalMoved,
          merged: result.totalMerged,
          created: missing.length,
          // サーバーが安全のため落とした写像は結果の ops に現れない
          skipped: Math.max(0, ops.length - result.ops.length)
        })
      );
      setSelectedIds(new Set());
      setEdits(new Map());
      // ページローカルの再取得を先に終わらせてから全体のキャッシュを捨てる
      // （逆にすると一覧の再検証が古いタグマスタを見て二重フェッチになる）
      await refresh();
      await invalidateTagCaches();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'タグの一括整理に失敗しました');
    } finally {
      // 戻し忘れるとボタンが永久に disabled になるので必ず finally で戻す
      setBusy(false);
      setIsConfirmOpen(false);
    }
  }, [selectedRows, costume, refresh, invalidateTagCaches]);

  return {
    isLoading,
    search,
    setSearch,
    rows,
    visibleRows,
    options,
    selectedIds,
    selectedCount: selectedRows.length,
    usageTotal,
    trashedTotal,
    newTagCount,
    newCostumes: costume && { count: costume.names.size, categoryName: costume.category.name },
    overLimit,
    allSelected,
    toggleRow,
    toggleAll,
    changeTargets,
    isConfirmOpen,
    openConfirm: useCallback(() => setIsConfirmOpen(true), []),
    closeConfirm: useCallback(() => setIsConfirmOpen(false), []),
    busy,
    canApply: selectedRows.length > 0 && !overLimit && !busy,
    apply,
    error,
    clearError: useCallback(() => setError(null), []),
    message,
    clearMessage: useCallback(() => setMessage(null), [])
  };
}
