/**
 * 責務: フィルムストリップ（差分グループの帯）。浮遊下パネルの上に出し、グループ内の
 *       ページを横一列のサムネイルで並べて現在ページを強調する（承認案 B-1）。
 *       見出し（「差分 N / M」）は持たない — 真下の `ViewerDiffChip` が常に同じ文言を出していて、
 *       帯にも出すと同じ値が上下に並ぶ。外したぶんサムネイルの幅に回す
 * 利用元: ViewerFloatingBottomPanel（`above` スロット経由。ViewerBody が組み立てる）
 * 依存: ViewerThumbImage / api.getContentPageUrl / utils/diffGroups の diffPageKey
 * 注意: 地・枠は浮遊パネルと同じトークン（`FLOATING_SURFACE` 等）。**サムネイルの上に
 *       乗るラベルだけ on-art**（design_system §1.5「浮遊メニューは on-art へ寄せない」）。
 *       現在ページの強調は `ring-2 ring-primary`（`ViewerThumbnailItem` と同じ）。
 *       開いた／現在ページが変わった直後に、そのサムネイルが見える位置へ
 *       `scrollIntoView({inline:'nearest'})` する。
 */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '../../services/api';
import { ViewerThumbImage } from './ViewerThumbImage';
import { diffPageKey } from '../../utils/diffGroups';
import { FLOATING_SURFACE, FLOATING_ICON, FLOATING_HOVER } from './floatingMenuStyles';
import type { DiffGroupPageRef } from '../../types/diffGroups';

interface Props {
  pages: DiffGroupPageRef[];
  currentKey: string;
  /** 家族が2件以上のときだけ値を返す */
  variantLabelFor: (contentId: number) => string | undefined;
  onJump: (ref: DiffGroupPageRef) => void;
  onClose: () => void;
}

export function ViewerDiffStrip({ pages, currentKey, variantLabelFor, onJump, onClose }: Props) {
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ inline: 'nearest' });
  }, [currentKey]);

  return (
    <div
      className={`${FLOATING_SURFACE} rounded-xl shadow-overlay flex items-center gap-2 px-3 py-2`}
    >
      {/* p-1 -m-1: overflow-x-auto が要素の外側に描かれる ring（2px）を切らないよう描画域を確保する */}
      <div className='-m-1 flex gap-1.5 overflow-x-auto p-1 no-scrollbar'>
        {pages.map((ref) => {
          const key = diffPageKey(ref);
          const isCurrent = key === currentKey;
          const variantLabel = variantLabelFor(ref.contentId);
          const thumbLabel = variantLabel
            ? `${variantLabel} の ${ref.page} ページ`
            : `${ref.page} ページ`;
          return (
            <button
              key={key}
              ref={isCurrent ? currentRef : undefined}
              type='button'
              onClick={() => onJump(ref)}
              aria-label={thumbLabel}
              className={cn(
                'relative shrink-0 size-16 overflow-hidden rounded-sm',
                isCurrent && 'ring-2 ring-primary'
              )}
            >
              <ViewerThumbImage
                src={api.getContentPageUrl(ref.contentId, ref.page, 'thumb')}
                alt={thumbLabel}
                loading='lazy'
                className='w-full h-full'
                imgClassName='w-full h-full object-contain'
              />
              <div className='absolute bottom-0.5 left-0.5 flex flex-col items-start gap-0.5'>
                {variantLabel && (
                  <span className='bg-on-art-scrim text-on-art-fg text-[10px] rounded-sm px-1 leading-none'>
                    {variantLabel}
                  </span>
                )}
                <span className='bg-on-art-scrim text-on-art-fg text-[10px] rounded-sm px-1 leading-none'>
                  {ref.page}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <button
        type='button'
        onClick={onClose}
        aria-label='差分の帯を閉じる'
        className={cn('ml-auto shrink-0 rounded-sm p-1', FLOATING_ICON, FLOATING_HOVER)}
      >
        <X className='size-4' />
      </button>
    </div>
  );
}
