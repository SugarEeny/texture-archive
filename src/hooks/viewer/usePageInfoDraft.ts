/**
 * 責務: ViewerPageInfoModal の下書き状態（評価スコア・タグ・ブックマークコメント）の
 *       保持と、open 時の初期化・変更判定（modified）・各項目のリセットを提供する。
 * 利用元: ViewerPageInfoModal
 * 依存: services/api の PageAnnotation・types/ui の ContentDetailBookmark・
 *       hooks/useTagForm の TagEntry（タグ入力欄と表現を共通化するため）
 * 注意: 初期値は `open` になった瞬間の annotation/bookmark を initialRef に固定する
 *       （閉じている間に props が差し替わっても同期しない。次のページを開く準備として
 *       裏で annotation/bookmark が更新されるケースがあるため）。
 */
import { useState, useEffect, useRef } from 'react';
import type { PageAnnotation, TagSuggestion } from '../../services/api';
import type { TagEntry } from '../useTagForm';
import type { ContentDetailBookmark } from '../../types/ui';

interface UsePageInfoDraftParams {
  open: boolean;
  annotation?: PageAnnotation;
  bookmark?: ContentDetailBookmark;
}

interface DraftInit {
  score: number | null;
  tags: TagEntry[];
  comment: string;
}

function toTagEntries(ann: PageAnnotation | undefined): TagEntry[] {
  // サーバは { id, title } を返す（name プロパティは存在しない）
  return (ann?.tags ?? []).map((t) => ({ id: t.id, name: t.title }));
}

function tagListEqual(a: TagEntry[], b: TagEntry[]) {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((t) => t.name));
  return b.every((t) => setA.has(t.name));
}

function computeInit(
  annotation: PageAnnotation | undefined,
  bookmark: ContentDetailBookmark | undefined
): DraftInit {
  return {
    score: annotation?.score ?? null,
    tags: toTagEntries(annotation),
    comment: bookmark?.comment ?? ''
  };
}

export function usePageInfoDraft({ open, annotation, bookmark }: UsePageInfoDraftParams) {
  const [score, setScore] = useState<number | null>(() => computeInit(annotation, bookmark).score);
  const [tags, setTags] = useState<TagEntry[]>(() => computeInit(annotation, bookmark).tags);
  const [comment, setComment] = useState(() => computeInit(annotation, bookmark).comment);

  const initialRef = useRef<DraftInit>(computeInit(annotation, bookmark));

  useEffect(() => {
    if (!open) return;
    const init = computeInit(annotation, bookmark);
    initialRef.current = init;
    // open した瞬間の annotation/bookmark へ下書きを揃える（他フォームの初期化と同じ形）
    setScore(init.score);
    setTags(init.tags);
    setComment(init.comment);
    // open のみをトリガーにする（閉じている間の annotation/bookmark 更新には反応しない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleAddTag(tag: TagSuggestion) {
    setTags((prev) => {
      if (prev.some((t) => t.name === tag.name)) return prev;
      return [...prev, { id: tag.id, name: tag.name, primaryParentTitle: tag.primaryParentTitle }];
    });
  }

  const init = initialRef.current;

  return {
    score,
    setScore,
    scoreModified: score !== init.score,
    resetScore: () => setScore(init.score),
    tags,
    setTags,
    tagsModified: !tagListEqual(tags, init.tags),
    resetTags: () => setTags(init.tags),
    handleAddTag,
    comment,
    setComment,
    bookmarkModified: comment !== init.comment,
    resetComment: () => setComment(init.comment)
  };
}
