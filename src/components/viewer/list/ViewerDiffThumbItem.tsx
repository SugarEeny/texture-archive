/**
 * 責務: ギャラリー「差分」タブのサムネイル1枚（現在ページの強調・選択モードのトグル・
 *       バリアントラベルの表示）
 * 利用元: ViewerDiffGroupSection
 * 依存: services/api の getContentPageUrl / ViewerThumbImage / utils/diffGroups の diffPageKey
 * 注意: 現在ページの強調は `ring-2 ring-primary`（`ViewerThumbnailItem` と同じ）。選択中は
 *       面 `bg-primary-soft` + 右上の Check にする — 属性タブ（`ViewerAttributeThumbItem`）は
 *       ring だけで選択を表すが、差分タブでは現在ページの ring と選択中が同時に起こり得るため、
 *       ここでは面で表現して衝突を避ける（承認済みデザイン案 A-1）。`src` は
 *       `getContentPageUrl(page.contentId, ...)` で組む — 家族横断で contentId が変わりうる
 *       ため、常に page 側の id を使う（呼び出し元の contentId を固定で使い回さない）。
 */
import { memo } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '../../../services/api';
import { ViewerThumbImage } from '../ViewerThumbImage';
import { diffPageKey } from '../../../utils/diffGroups';
import type { DiffGroupPageRef } from '../../../types/diffGroups';

const SIZE_PX = { sm: 96, md: 128, lg: 176 } as const;

interface Props {
  page: DiffGroupPageRef;
  isCurrent: boolean;
  /** 選択モードか。false のときは selected を見ずクリックでジャンプする（判断は親） */
  selectable: boolean;
  selected: boolean;
  /** 家族が2件以上のときだけ渡される。無ければラベルを描かない */
  variantLabel?: string;
  onActivate: (page: DiffGroupPageRef) => void;
  size?: 'sm' | 'md' | 'lg';
}

export const ViewerDiffThumbItem = memo(function ViewerDiffThumbItem({
  page,
  isCurrent,
  selectable,
  selected,
  variantLabel,
  onActivate,
  size = 'md'
}: Props) {
  const showSelected = selectable && selected;
  const label = variantLabel ? `${variantLabel} の ${page.page} ページ` : `${page.page} ページ`;

  return (
    <button
      type='button'
      aria-pressed={selectable ? selected : undefined}
      aria-label={label}
      data-diff-key={diffPageKey(page)}
      onClick={() => onActivate(page)}
      style={{ width: SIZE_PX[size] }}
      className={cn(
        'relative aspect-square overflow-hidden rounded-lg bg-muted',
        isCurrent && 'ring-2 ring-primary',
        showSelected && 'bg-primary-soft'
      )}
    >
      <ViewerThumbImage
        src={api.getContentPageUrl(page.contentId, page.page, 'thumb')}
        alt={`${page.page} ページ`}
        loading='lazy'
        className='w-full h-full'
        imgClassName='w-full h-full object-contain'
      />
      <div className='absolute bottom-1 left-1 flex flex-col items-start gap-1'>
        {variantLabel && (
          <span className='bg-on-art-scrim text-on-art-fg text-[10px] rounded-sm px-1 leading-none'>
            {variantLabel}
          </span>
        )}
        <span className='bg-on-art-scrim text-on-art-fg text-xs rounded-sm px-1 leading-none'>
          p.{page.page}
        </span>
      </div>
      {showSelected && (
        <div className='absolute top-1 right-1 rounded-full bg-on-art-scrim p-0.5'>
          <Check data-testid='diff-selected-marker' className='size-3 text-on-art-fg' />
        </div>
      )}
    </button>
  );
});
