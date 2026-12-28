import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TagImage } from '@/components/tags/TagImage';
import { MODIFIED_BORDER } from '@/components/common/modifiedStyles';
import { ICON_ACCEPT_ATTR } from '@/utils/entityIconFile';
import { cn } from '@/lib/utils';
import type { TagImagePickApi } from '@/hooks/useTagImagePick';
import { TagImageContentPicker } from './TagImageContentPicker';

interface Props {
  tagId: number;
  tagName: string;
  /** 状態は `useTagImagePick`（フォームの state 側が持つ） */
  pick: TagImagePickApi;
}

/**
 * タグ編集ダイアログの画像欄（編集時だけ出す）。72px の正方形プレビュー + 3 つの操作。
 * 画像が無いときは「画像を外す」を出さない（外すものが無い）。
 * ボタンは flex-wrap で、狭い幅（SP）では折り返す。
 */
export function TagImageField({ tagId, tagName, pick }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // 同じファイルを選び直しても change が発火するよう値を空へ戻す
    e.target.value = '';
    if (file) pick.selectFile(file);
  };

  return (
    <div className='flex items-center gap-3'>
      <TagImage
        tagId={tagId}
        iconPath={null}
        src={pick.displayUrl}
        className={cn('size-18 border', pick.isDirty ? MODIFIED_BORDER : 'border-border')}
      />
      <div className='flex min-w-0 flex-col gap-1.5'>
        <div className='flex flex-wrap gap-1.5'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => inputRef.current?.click()}
          >
            ファイルを選ぶ
          </Button>
          <Button type='button' variant='outline' size='sm' onClick={() => setPickerOpen(true)}>
            作品から選ぶ
          </Button>
          {pick.displayUrl !== null && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='text-muted-foreground'
              onClick={pick.clear}
            >
              画像を外す
            </Button>
          )}
        </div>
        {pick.error && <p className='text-xs text-destructive'>{pick.error}</p>}
      </div>
      <input
        ref={inputRef}
        type='file'
        accept={ICON_ACCEPT_ATTR}
        className='hidden'
        onChange={handleFileChange}
      />
      <TagImageContentPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        tagId={tagId}
        tagName={tagName}
        onConfirm={pick.selectContent}
      />
    </div>
  );
}
