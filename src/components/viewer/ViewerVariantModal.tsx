import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, X } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import type { ResolvedVariantMember } from '../../utils/variantDisplay';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: ResolvedVariantMember[];
  /** バリアント選択時に呼ばれる。クローズ・履歴調整は呼び出し元に委譲 */
  onSelect: (id: number) => void;
}

/**
 * バリアント一覧モーダル。
 * ビューアー（画像/動画/文章）に加えて、コンテンツ一覧ページのコンテキストメニュー
 * 「バリアント一覧」からも使う（members の解決方法だけが呼び出し元で異なる）。
 */
export function ViewerVariantModal({ open, onOpenChange, members, onSelect }: Props) {
  const handleClick = (member: ResolvedVariantMember) => {
    if (member.isActive) {
      onOpenChange(false);
      return;
    }
    if (!member.isViewerSupported) return;
    // クローズと履歴調整は onSelect 先（useVariantSwitchNavigation）に委譲
    onSelect(member.id);
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      closeOnBackdropClick
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          バリアント
        </DialogPrimitive.Title>
        <button
          type='button'
          onClick={() => onOpenChange(false)}
          title='閉じる'
          className='p-1 rounded-sm hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      <div
        data-testid='variant-grid'
        className='flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-2 md:grid-cols-3 gap-1 items-start'
      >
        {members.map((m) => (
          <button
            key={m.id}
            type='button'
            data-testid={`variant-item-${m.id}`}
            onClick={() => handleClick(m)}
            disabled={!m.isViewerSupported && !m.isActive}
            className={[
              'flex flex-col w-full p-2 rounded-lg transition-colors',
              // 選択中は面 + 文字色だけ（docs/design_system.md §6）。
              // 文字色はここで決め、下の span は継承させる
              m.isActive
                ? 'bg-primary-soft text-primary'
                : m.isViewerSupported
                  ? 'hover:bg-accent cursor-pointer'
                  : 'opacity-40 cursor-not-allowed'
            ].join(' ')}
          >
            <div className='relative w-full aspect-square rounded-sm overflow-hidden'>
              {m.thumbnailUrl ? (
                <img src={m.thumbnailUrl} alt={m.title} className='w-full h-full object-contain' />
              ) : (
                <ContentTypePlaceholder contentTypeId={m.contentTypeId} iconSize={32} tone='dark' />
              )}
              {m.isActive && (
                <div className='absolute top-1 right-1 rounded-full bg-on-art-scrim p-0.5'>
                  <Check data-testid='variant-active-marker' className='size-3 text-on-art-fg' />
                </div>
              )}
            </div>
            <div className='mt-1.5 px-1'>
              <span className='block text-sm font-medium line-clamp-2 break-words text-center'>
                {m.displayLabel}
              </span>
            </div>
          </button>
        ))}
      </div>
    </UnifiedModal>
  );
}
