import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X, LayoutGrid, Undo2 } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '../ui/button';
import { PageAttributePreviewHeader } from './PageAttributePreviewHeader';
import { PageAttributeSection } from './PageAttributeSection';
import { usePageAttributeDraft } from '../../hooks/viewer/usePageAttributeDraft';
import { describeCbzHint } from '../../utils/pageAttributeDisplay';
import type { PageName } from '../../hooks/viewer/usePageMetas';
import type { PageAttribute, PageAttributeInput } from '../../types/pageAttribute';
import type { ComicInfo } from '../../types/comicInfo';

interface PageAttributeProp {
  value: PageAttribute | undefined;
  comicInfo: ComicInfo | null;
  /** 保存の成否を返す（このモーダルは見ないが、一括適用と同じ save を共有するため型を合わせる） */
  onSave: (page: number, input: PageAttributeInput) => Promise<boolean>;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: number;
  contentId: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  pageNames: Map<number, PageName>;
  pageAttribute: PageAttributeProp;
  /** ギャラリーの属性タブ（複数ページの一括設定）へ移る。渡さなければ導線を出さない */
  onOpenBulk?: () => void;
}

/** ページ属性（種別・単独表示・章題）専用の編集モーダル（B-2: 縦積み + 小プレビュー） */
export function ViewerPageAttributeModal({
  open,
  onOpenChange,
  page,
  contentId,
  naturalSizes,
  pageNames,
  pageAttribute,
  onOpenBulk
}: Props) {
  const [saving, setSaving] = useState(false);
  const { attr, setAttr, isModified, reset } = usePageAttributeDraft({
    open,
    value: pageAttribute.value
  });

  async function handleSave() {
    setSaving(true);
    try {
      if (isModified) {
        await pageAttribute.onSave(page, {
          type: attr.type,
          doublePage: attr.doublePage,
          bookmark: attr.bookmark.trim() || null
        });
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  // DB 行（pageAttribute.value）が無いページだけ、cbz 由来の値を注記として見せる
  // （DB 行があるページは既に確定済みの値が入力欄に出ているため、二重の情報提示になる）
  const cbzHint = pageAttribute.value ? null : describeCbzHint(pageAttribute.comicInfo, page);

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          ページ属性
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
      <div className='flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-6'>
        <PageAttributePreviewHeader
          contentId={contentId}
          page={page}
          pageNames={pageNames}
          naturalSizes={naturalSizes}
        />
        <PageAttributeSection
          type={attr.type}
          onTypeChange={(type) => setAttr({ type })}
          doublePage={attr.doublePage}
          onDoublePageChange={(doublePage) => setAttr({ doublePage })}
          bookmark={attr.bookmark}
          onBookmarkChange={(v) => setAttr({ bookmark: v })}
          cbzHint={cbzHint}
        />
      </div>
      <div className='shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-4 border-t border-border'>
        {onOpenBulk ? (
          // 下書きを黙って捨てないため、変更がある間は移れない（理由は title で示す）
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={onOpenBulk}
            disabled={isModified}
            title={isModified ? '変更を保存するか戻してから開けます' : undefined}
          >
            <LayoutGrid className='size-4' />
            複数ページをまとめて設定
          </Button>
        ) : (
          <div />
        )}
        <div className='flex gap-2'>
          {isModified && (
            <Button type='button' variant='ghost' size='sm' onClick={reset}>
              <Undo2 className='size-4' />
              変更を戻す
            </Button>
          )}
          <Button type='button' variant='ghost' size='sm' onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button type='button' size='sm' onClick={handleSave} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
