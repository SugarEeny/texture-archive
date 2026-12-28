import { useState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { MomentBookmarkFields } from './MomentBookmarkFields';
import type { BookmarkState } from './MomentBookmarkFields';
import { PageMetaScoreRow } from './PageMetaScoreRow';
import { PageMetaTagPicker } from './PageMetaTagPicker';
import type { MomentAnnotation, TagSuggestion } from '../../services/api';
import type { TagEntry } from '../../hooks/useTagForm';
import type { ContentDetailBookmark } from '../../types/ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * 左ペインに出すプレビュー。動画は当該フレーム、音声は渡さない
   * （渡さないと左ペインごと出さず 1 カラムになる）
   */
  preview?: ReactNode;
  /** 開く時点の再生位置(ms)。新規時=現在位置、編集時=bookmark.positionStart */
  startMs: number;
  /** 既存モーメントのブックマーク（編集時）。null=新規 */
  bookmark?: ContentDetailBookmark | null;
  /** A-B 区間リピートから持ち込んだ終了(ms)。新規モードでのみ有効（第15段） */
  initialEndMs?: number;
  /** 既存モーメントの注釈（編集時）。 */
  annotation?: MomentAnnotation | null;
  onSaveMoment: (
    positionMs: number,
    bmState: BookmarkState,
    score: number | null,
    tags: { id?: number | null; name?: string }[]
  ) => Promise<void>;
  onDeleteMoment?: (bookmark: ContentDetailBookmark) => Promise<void>;
}

function toTagEntries(ann: MomentAnnotation | null | undefined): TagEntry[] {
  return (ann?.tags ?? []).map((t) => ({ id: t.id, name: t.title }));
}

function tagListEqual(a: TagEntry[], b: TagEntry[]) {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((t) => t.name));
  return b.every((t) => setA.has(t.name));
}

/** モーメント情報モーダル（新規/編集兼用。動画・音声で共用）。
 *  左: プレビュー（渡されたときだけ） / 右: しおり(点/範囲)+評価+タグ */
export function MomentInfoModal({
  open,
  onOpenChange,
  preview,
  startMs,
  bookmark,
  initialEndMs,
  annotation,
  onSaveMoment,
  onDeleteMoment
}: Props) {
  const [score, setScore] = useState<number | null>(annotation?.score ?? null);
  const [tags, setTags] = useState<TagEntry[]>(() => toTagEntries(annotation));
  const [bmState, setBmState] = useState<BookmarkState | null>(null);
  const timeless = bookmark?.kind === 'file';
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const initialRef = useRef({ score: annotation?.score ?? null, tags: toTagEntries(annotation) });

  useEffect(() => {
    if (!open) return;
    const init = { score: annotation?.score ?? null, tags: toTagEntries(annotation) };
    initialRef.current = init;
    setScore(init.score);
    setTags(init.tags);
    setBmState(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleAddTag(tag: TagSuggestion) {
    if (!tags.some((t) => t.name === tag.name)) {
      setTags((prev) => [
        ...prev,
        { id: tag.id, name: tag.name, primaryParentTitle: tag.primaryParentTitle }
      ]);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      // ユーザーが何も触らずに保存したときの経路。initialEndMs 未指定なら従来と同じ値になる
      const fallbackEnd = bookmark?.positionEnd ?? initialEndMs;
      const effectiveBm: BookmarkState = bmState ?? {
        isRange: !timeless && fallbackEnd != null,
        startMs: timeless ? 0 : (bookmark?.positionStart ?? startMs),
        endMs: timeless ? undefined : (fallbackEnd ?? undefined),
        comment: bookmark?.comment ?? ''
      };
      await onSaveMoment(
        effectiveBm.startMs,
        effectiveBm,
        score,
        tags.map((t) => ({ id: t.id, name: t.name }))
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!bookmark || !onDeleteMoment) return;
    setDeleting(true);
    try {
      await onDeleteMoment(bookmark);
      onOpenChange(false);
    } finally {
      setDeleting(false);
    }
  }

  const init = initialRef.current;
  const scoreModified = score !== init.score;
  const tagsModified = !tagListEqual(tags, init.tags);
  const bmModified = bmState != null;
  const isEdit = bookmark != null;

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          {isEdit ? 'ブックマーク編集' : 'ブックマークを追加'}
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
      <div className='flex flex-col md:flex-row flex-1 min-h-0 overflow-y-auto md:overflow-hidden'>
        {preview && (
          <div className='md:w-2/5 shrink-0 border-b md:border-b-0 md:border-r border-border md:overflow-y-auto md:h-full'>
            {preview}
          </div>
        )}
        <div className='flex-1 flex flex-col md:overflow-y-auto md:min-h-0'>
          <MomentBookmarkFields
            startMs={bookmark?.positionStart ?? startMs}
            bookmark={bookmark ?? undefined}
            initialEndMs={initialEndMs}
            timeless={timeless}
            isModified={bmModified}
            onReset={() => setBmState(null)}
            onStateChange={setBmState}
          />
          <PageMetaScoreRow
            score={score}
            onChange={setScore}
            isModified={scoreModified}
            onReset={() => setScore(init.score)}
          />
          <PageMetaTagPicker
            tags={tags}
            onAdd={handleAddTag}
            onRemove={(i) => setTags((p) => p.filter((_, idx) => idx !== i))}
            isModified={tagsModified}
            onReset={() => setTags(init.tags)}
          />
        </div>
      </div>
      <div className='flex items-center justify-between px-4 pb-4 pt-3 border-t border-border shrink-0'>
        <div>
          {isEdit && onDeleteMoment && (
            <button
              type='button'
              onClick={handleDelete}
              disabled={deleting}
              className='text-sm text-destructive hover:text-destructive/80 px-2 py-1 disabled:opacity-50'
            >
              {deleting ? '削除中…' : 'ブックマークを削除'}
            </button>
          )}
        </div>
        <div className='flex gap-2'>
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
      </div>
    </UnifiedModal>
  );
}
