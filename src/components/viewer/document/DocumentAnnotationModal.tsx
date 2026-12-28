import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TagEntry } from '../../../hooks/useTagForm';
import type { MomentAnnotation, TagSuggestion } from '../../../services/api';
import { UnifiedModal } from '../../UnifiedModal';
import { PageMetaScoreRow } from '../PageMetaScoreRow';
import { PageMetaTagPicker } from '../PageMetaTagPicker';
import { BookmarkListAddButton } from '../../bookmarkList/BookmarkListAddButton';

export interface DocumentAnnotationTarget {
  /** グローバル文字オフセット（点しおり位置 / 注釈キー） */
  offset: number;
  snippet: string;
  comment: string;
  /** 既存しおり（編集時）。null=新規しおり */
  bookmarkId: number | null;
}

interface DocumentAnnotationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: DocumentAnnotationTarget | null;
  annotation: MomentAnnotation | null;
  onSave: (data: {
    offset: number;
    bookmarkId: number | null;
    comment: string;
    score: number | null;
    tags: { id?: number | null; name?: string }[];
  }) => Promise<void>;
  onDelete?: (bookmarkId: number) => Promise<void>;
  /** 既存しおりをリストへ入れるときに写す章名（目次が無ければ null） */
  listChapterTitle?: string | null;
}

function toTagEntries(ann: MomentAnnotation | null): TagEntry[] {
  return (ann?.tags ?? []).map((t) => ({ id: t.id, name: t.title }));
}

/** 文章ビューアーのしおり/注釈編集モーダル（本文抜粋 + コメント + 評価 + タグ）。 */
export function DocumentAnnotationModal({
  open,
  onOpenChange,
  target,
  annotation,
  onSave,
  onDelete,
  listChapterTitle = null
}: DocumentAnnotationModalProps) {
  const [comment, setComment] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const [tags, setTags] = useState<TagEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    if (!open) return;
    setComment(target?.comment ?? '');
    setScore(annotation?.score ?? null);
    setTags(toTagEntries(annotation));
    // open 時のみ初期化（target/annotation の後続変化は無視）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!target) return null;

  const handleAddTag = (tag: TagSuggestion) => {
    if (!tags.some((t) => t.name === tag.name)) {
      setTags((prev) => [...prev, { id: tag.id, name: tag.name }]);
    }
  };

  const handleSave = async () => {
    const t = targetRef.current;
    if (!t) return;
    setSaving(true);
    try {
      await onSave({
        offset: t.offset,
        bookmarkId: t.bookmarkId,
        comment,
        score,
        tags: tags.map((tag) => ({ id: tag.id, name: tag.name }))
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (target.bookmarkId == null || !onDelete) return;
    await onDelete(target.bookmarkId);
    onOpenChange(false);
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          {target.bookmarkId == null ? 'ブックマークを追加' : 'ブックマークを編集'}
        </DialogPrimitive.Title>
        <button
          type='button'
          aria-label='閉じる'
          onClick={() => onOpenChange(false)}
          className='p-1 rounded-sm hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-sm'>
        <p className='rounded-lg bg-muted p-3 text-muted-foreground line-clamp-3'>
          {target.snippet}
        </p>
        <label className='block'>
          <span className='mb-1 block text-muted-foreground'>コメント</span>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            className='w-full rounded-lg border border-input bg-transparent p-2'
          />
        </label>
        <PageMetaScoreRow score={score} onChange={setScore} />
        <PageMetaTagPicker
          tags={tags}
          onAdd={handleAddTag}
          onRemove={(i) => setTags((p) => p.filter((_, idx) => idx !== i))}
        />
      </div>
      <div className='flex flex-wrap items-center justify-between gap-y-2 px-4 pb-4 pt-3 border-t border-border shrink-0'>
        <div className='flex items-center gap-2'>
          {target.bookmarkId != null && onDelete && (
            <button
              type='button'
              onClick={handleDelete}
              aria-label='ブックマークを削除'
              className='text-sm whitespace-nowrap text-destructive hover:text-destructive/80 px-2 py-1'
            >
              削除
            </button>
          )}
          {target.bookmarkId != null && (
            <BookmarkListAddButton
              bookmarkId={target.bookmarkId}
              excerpt={target.snippet}
              chapterTitle={listChapterTitle ?? undefined}
              className='h-8'
            />
          )}
        </div>
        <div className='ml-auto flex gap-2'>
          <button
            type='button'
            onClick={() => onOpenChange(false)}
            className='text-sm whitespace-nowrap text-muted-foreground hover:text-foreground px-3 py-1'
          >
            キャンセル
          </button>
          <button
            type='button'
            onClick={handleSave}
            disabled={saving}
            className='rounded-lg bg-primary text-primary-foreground px-4 py-1 text-sm whitespace-nowrap disabled:opacity-50'
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </UnifiedModal>
  );
}
