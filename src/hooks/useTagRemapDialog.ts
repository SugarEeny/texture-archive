import { useCallback, useMemo, useState } from 'react';
import { useOrderedTags } from '@/hooks/useOrderedTags';
import { includesMatch } from '@/utils/kanaMatch';
import type {
  TagCategoryWithCount,
  TagDetail,
  TagRemapOp,
  TagRemapPreview,
  TagSuggestion
} from '@/services/api';

/** 引き継ぎ先1件。`TagSelectedPanel` の TagEntry として渡せる形に揃えている */
export interface RemapTargetEntry {
  id: number;
  name: string;
  primaryParentTitle: string | null;
}

interface Params {
  fromTag: TagDetail;
  categories: TagCategoryWithCount[];
  allTags: TagDetail[];
  onPreview: (op: TagRemapOp) => Promise<TagRemapPreview>;
  onApply: (op: TagRemapOp) => Promise<void>;
  /** 適用が成功したときだけ呼ぶ（失敗時はエラーを見せたいので閉じない） */
  onDone: () => void;
}

/**
 * タグの統合・分割ダイアログの状態。**統合と分割は同じ操作**なので、
 * 「元タグ1つ → 引き継ぎ先 N 個」という1つの写像だけを組み立てる（N=1 で統合・N≥2 で分割）。
 *
 * 要点は「下見を見ないと実行できない」ことと、
 * **写像を変えたら下見を捨てる**こと。undo が無いため、
 * 画面に出ている件数と実際に実行される内容がずれる状態を作ってはいけない。
 */
export function useTagRemapDialog({
  fromTag,
  categories,
  allTags,
  onPreview,
  onApply,
  onDone
}: Params) {
  const [targets, setTargets] = useState<RemapTargetEntry[]>([]);
  const [primaryId, setPrimaryId] = useState<number | null>(null);
  /** null は、まだ自分で選んでいない */
  const [chosenKeepAlias, setKeepAlias] = useState<boolean | null>(null);
  // 統合なら元の名前は同じものの別の呼び名。分割した先（衣装など）には関係の無い名前になる
  const keepAlias = chosenKeepAlias ?? targets.length < 2;
  const [filterText, setFilterText] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null | undefined>(
    undefined
  );
  const [preview, setPreview] = useState<TagRemapPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  /** 写像に効く入力を触ったら必ず通す。下見の件数と実行内容のずれを構造的に防ぐ */
  const invalidatePreview = useCallback(() => {
    setPreview(null);
    setError(null);
  }, []);

  const addTarget = useCallback(
    (tag: TagSuggestion) => {
      if (targets.some((t) => t.id === tag.id)) return;
      setTargets([
        ...targets,
        { id: tag.id, name: tag.name, primaryParentTitle: tag.primaryParentTitle }
      ]);
      // 最初の1件は自動的に主たる引き継ぎ先にする（未選択のまま実行させない）
      if (targets.length === 0) setPrimaryId(tag.id);
      setFilterText('');
      invalidatePreview();
    },
    [targets, invalidatePreview]
  );

  const removeTargetAt = useCallback(
    (index: number) => {
      const next = targets.filter((_, i) => i !== index);
      setTargets(next);
      // 主たる引き継ぎ先が消えたら先頭へ寄せる（サーバー既定と同じ「先頭」に揃う）
      if (!next.some((t) => t.id === primaryId)) setPrimaryId(next[0]?.id ?? null);
      invalidatePreview();
    },
    [targets, primaryId, invalidatePreview]
  );

  const selectPrimary = useCallback(
    (id: number) => {
      setPrimaryId(id);
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const toggleKeepAlias = useCallback(
    (next: boolean) => {
      setKeepAlias(next);
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const candidateCategories = useMemo(
    () => [
      { id: undefined, name: '全て' },
      { id: null, name: '未分類' },
      ...categories.map((c) => ({ id: c.id as number | null | undefined, name: c.name }))
    ],
    [categories]
  );

  const orderedTags = useOrderedTags(allTags);
  const suggestions: TagSuggestion[] = useMemo(() => {
    const chosen = new Set(targets.map((t) => t.id));
    const q = filterText.trim();
    return orderedTags
      .filter((t) => t.id !== fromTag.id) // 自己統合はサーバーが 400 で弾く
      .filter((t) => !chosen.has(t.id))
      .filter((t) =>
        selectedCategoryId === undefined
          ? true
          : selectedCategoryId === null
            ? t.categoryId === null
            : t.categoryId === selectedCategoryId
      )
      .filter((t) => !q || includesMatch(t.name, q));
  }, [orderedTags, fromTag.id, targets, filterText, selectedCategoryId]);

  const op: TagRemapOp | null = useMemo(() => {
    if (targets.length === 0) return null;
    const toTagIds = targets.map((t) => t.id);
    return {
      fromTagId: fromTag.id,
      toTagIds,
      // 1件のときは送らない（サーバーが toTagIds[0] を使う。選ばせてもいないのに指定しない）
      ...(toTagIds.length >= 2 && primaryId !== null && { primaryToTagId: primaryId }),
      keepAlias
    };
  }, [fromTag.id, targets, primaryId, keepAlias]);

  const runPreview = useCallback(async () => {
    if (!op) return;
    setIsPreviewing(true);
    setError(null);
    try {
      setPreview(await onPreview(op));
    } catch (e) {
      // 400 / 404 / 409 は日本語の文言で返ってくるのでそのまま見せる
      setPreview(null);
      setError(e instanceof Error ? e.message : 'タグの統合・分割の下見に失敗しました');
    } finally {
      setIsPreviewing(false);
    }
  }, [op, onPreview]);

  const runApply = useCallback(async () => {
    // 下見を見ていない写像は実行しない（ボタンの disabled だけに頼らない）
    if (!op || !preview) return;
    setIsApplying(true);
    setError(null);
    try {
      await onApply(op);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'タグの統合・分割に失敗しました');
    } finally {
      setIsApplying(false);
    }
  }, [op, preview, onApply, onDone]);

  /** 注釈（ページ単位のタグ）の合計。作品付与の合計と混ぜないよう別に出す */
  const annotationTotals = useMemo(() => {
    const first = preview?.ops[0];
    if (!first) return null;
    let moved = 0;
    let merged = 0;
    for (const t of first.targets) {
      moved += t.annotationMoved;
      merged += t.annotationMerged;
    }
    // 注釈が1件も動かないなら行ごと出さない（0件の行は読み手のノイズにしかならない）
    return { moved, merged, total: moved + merged };
  }, [preview]);

  const isBusy = isPreviewing || isApplying;

  return {
    targets,
    primaryId,
    keepAlias,
    filterText,
    setFilterText,
    selectedCategoryId,
    setSelectedCategoryId,
    candidateCategories,
    suggestions,
    addTarget,
    removeTargetAt,
    selectPrimary,
    toggleKeepAlias,
    preview,
    annotationTotals,
    error,
    isBusy,
    isApplying,
    /** 引き継ぎ先が2つ以上のときだけ階層の引き継ぎ先を選ばせる */
    showPrimaryPicker: targets.length >= 2,
    canPreview: targets.length > 0 && !isBusy,
    canApply: preview !== null && targets.length > 0 && !isBusy,
    runPreview,
    runApply
  };
}
