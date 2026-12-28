import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import { ContentTypePlaceholder } from '@/components/common/ContentTypePlaceholder';
import { useTagIconCandidates } from '@/hooks/useTagIconCandidates';
import { cn } from '@/lib/utils';
import type { TagIconCandidate } from '@/services/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tagId: number;
  tagName: string;
  /** 選んだ作品の id とサムネ URL（プレビュー表示用）。呼んだあと自分で閉じる */
  onConfirm: (contentId: number, previewUrl: string) => void;
}

function Tile({
  item,
  selected,
  onSelect
}: {
  item: TagIconCandidate;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type='button'
      disabled={item.thumbnailUrl === null}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-lg p-1.5 text-left text-xs transition-colors',
        'hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
        selected && 'bg-primary-soft text-primary hover:bg-primary-soft'
      )}
    >
      <span className='relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-sm bg-muted'>
        {item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt=''
            loading='lazy'
            className='h-full w-full object-contain'
          />
        ) : (
          <ContentTypePlaceholder contentTypeId={item.contentTypeId} iconSize={24} />
        )}
      </span>
      <span className='truncate'>{item.title}</span>
    </button>
  );
}

/** タグが付いた作品のサムネから画像を選ぶモーダル。編集ダイアログの上に重ねて開く */
export function TagImageContentPicker({ open, onOpenChange, tagId, tagName, onConfirm }: Props) {
  const { items, total, loading, error } = useTagIconCandidates(tagId, open);
  // 選択はこのコンポーネントの state なので、閉じる経路（確定・キャンセル・外側）はすべて handleOpenChange を通して空へ戻す
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = items.find((i) => i.contentId === selectedId) ?? null;

  const confirm = () => {
    if (!selected?.thumbnailUrl) return;
    onConfirm(selected.contentId, selected.thumbnailUrl);
    handleOpenChange(false);
  };
  const handleOpenChange = (next: boolean) => {
    if (!next) setSelectedId(null);
    onOpenChange(next);
  };

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={handleOpenChange}
      layer='stacked'
      blurBackground={false}
      className='flex max-h-[80vh] w-full max-w-[560px] flex-col p-5'
    >
      <h2 className='text-base font-semibold'>このタグの作品から選ぶ</h2>
      {!loading && !error && (
        <p className='mb-3 text-xs text-muted-foreground'>
          {tagName}
          {'\u3000'}
          {total} 作品
        </p>
      )}
      <div className='min-h-40 flex-1 overflow-y-auto'>
        {error && <p className='py-8 text-center text-sm text-destructive'>{error}</p>}
        {!error && !loading && items.length === 0 && (
          <p className='py-8 text-center text-sm text-muted-foreground'>
            このタグが付いた作品はまだありません
          </p>
        )}
        {items.length > 0 && (
          <div data-testid='tag-image-candidates' className='grid grid-cols-3 gap-1 sm:grid-cols-4'>
            {items.map((item) => (
              <Tile
                key={item.contentId}
                item={item}
                selected={item.contentId === selectedId}
                onSelect={() => setSelectedId(item.contentId)}
              />
            ))}
          </div>
        )}
      </div>
      <div className='mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <p className='text-xs text-muted-foreground'>
          選んだ画像はコピーして保存します。作品を削除しても残ります。
        </p>
        <div className='flex shrink-0 justify-end gap-2'>
          <Button variant='ghost' onClick={() => handleOpenChange(false)}>
            キャンセル
          </Button>
          <Button disabled={!selected?.thumbnailUrl} onClick={confirm}>
            この画像にする
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
