import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { PageInfoPreview } from './PageInfoPreview';
import { PageInfoBookmarkSection } from './PageInfoBookmarkSection';
import { PageMetaScoreRow } from './PageMetaScoreRow';
import { PageMetaTagPicker } from './PageMetaTagPicker';
import { usePageInfoDraft } from '../../hooks/viewer/usePageInfoDraft';
import type { PageAnnotation } from '../../services/api';
import type { ContentDetailBookmark } from '../../types/ui';
import type { PageQuality } from '../../types/pageQuality';
import type { PageName } from '../../hooks/viewer/usePageMetas';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: number;
  contentId: number;
  pageQuality: PageQuality;
  pageNames: Map<number, PageName>;
  annotation?: PageAnnotation;
  bookmark?: ContentDetailBookmark;
  onSaveAnnotation: (
    page: number,
    data: { score?: number | null; tags?: { id?: number | null; name?: string }[] }
  ) => Promise<void>;
  onAddBookmark: (page: number, comment?: string) => Promise<void>;
  onUpdateBookmark: (bookmarkId: number, comment: string | null) => Promise<void>;
  onDeleteBookmark: (bookmarkId: number) => Promise<void>;
}

export function ViewerPageInfoModal({
  open,
  onOpenChange,
  page,
  contentId,
  pageQuality,
  pageNames,
  annotation,
  bookmark,
  onSaveAnnotation,
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark: _onDeleteBookmark
}: Props) {
  const [saving, setSaving] = useState(false);
  const {
    score,
    setScore,
    scoreModified,
    resetScore,
    tags,
    setTags,
    tagsModified,
    resetTags,
    handleAddTag,
    comment,
    setComment,
    bookmarkModified,
    resetComment
  } = usePageInfoDraft({ open, annotation, bookmark });

  async function handleSave() {
    setSaving(true);
    try {
      await onSaveAnnotation(page, { score, tags: tags.map((t) => ({ id: t.id, name: t.name })) });
      if (bookmark) {
        await onUpdateBookmark(bookmark.id, comment || null);
      } else {
        await onAddBookmark(page, comment || undefined);
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  const title = bookmark ? 'ブックマーク編集' : 'ブックマークを追加';

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          {title}
        </DialogPrimitive.Title>
        <button
          type='button'
          aria-label='閉じる'
          onClick={() => onOpenChange(false)}
          className='p-1 rounded-sm hover:bg-accent'
        >
          <X className='w-4 h-4' />
        </button>
      </div>
      <div className='text-xs text-muted-foreground px-4 pt-2 shrink-0'>ページ {page}</div>
      {/* SP: ボディ全体を縦スクロール / PC: 左右カラムがそれぞれ独立スクロール */}
      <div className='flex flex-col md:flex-row flex-1 min-h-0 overflow-y-auto md:overflow-hidden'>
        <div className='md:w-2/5 shrink-0 border-b md:border-b-0 md:border-r border-border md:overflow-y-auto md:h-full'>
          <PageInfoPreview
            contentId={contentId}
            page={page}
            pageQuality={pageQuality}
            pageNames={pageNames}
          />
        </div>
        <div className='flex-1 flex flex-col md:overflow-y-auto md:min-h-0'>
          <PageInfoBookmarkSection
            comment={comment}
            onCommentChange={setComment}
            isModified={bookmarkModified}
            onReset={resetComment}
          />
          <PageMetaScoreRow
            score={score}
            onChange={setScore}
            isModified={scoreModified}
            onReset={resetScore}
          />
          <PageMetaTagPicker
            tags={tags}
            onAdd={handleAddTag}
            onRemove={(i) => setTags((p) => p.filter((_, idx) => idx !== i))}
            isModified={tagsModified}
            onReset={resetTags}
          />
        </div>
      </div>
      <div className='flex justify-end gap-2 px-4 pb-4 pt-3 border-t border-border shrink-0'>
        <button
          type='button'
          onClick={() => onOpenChange(false)}
          className='text-sm text-muted-foreground hover:text-foreground px-3 py-1'
        >
          キャンセル
        </button>
        <button
          type='button'
          onClick={handleSave}
          disabled={saving}
          className='rounded-lg bg-primary text-primary-foreground px-4 py-1 text-sm disabled:opacity-50'
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </UnifiedModal>
  );
}
