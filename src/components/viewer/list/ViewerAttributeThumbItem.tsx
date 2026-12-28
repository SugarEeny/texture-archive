/**
 * 責務: ギャラリー「属性」タブのサムネイル1枚（選択トグル + ページ属性バッジの表示）
 * 利用元: ViewerAttributeGrid
 * 依存: services/api の getContentPageUrl / ViewerThumbImage / utils/pageAttributeBadges の
 *       PageAttributeBadge
 * 注意: 現在ページの強調（isCurrent）は持たない。選択中は `ring-2 ring-primary` の枠を使うため、
 *       同じ見た目の強調を二重に持つと競合する（設計で確定済み）。badge は「未指定なら描かない」
 *       契約（空のバッジオブジェクトを渡す運用にはしていない。呼び出し側の Map lookup がそのまま
 *       undefined を渡せる形）。button の `data-page` はスイープの当たり判定の目印
 *       （`useSweepSelection` → `pageFromElement`）。付け替えるとドラッグ選択が効かなくなる。
 */
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '../../../services/api';
import { ViewerThumbImage } from '../ViewerThumbImage';
import type { PageAttributeBadge } from '../../../utils/pageAttributeBadges';

interface Props {
  page: number;
  contentId: number;
  selected: boolean;
  badge?: PageAttributeBadge;
  thumbFit: 'cover' | 'contain';
  onToggle: (page: number) => void;
}

function spreadLabel(spread: PageAttributeBadge['spread']): string | null {
  if (spread === 'single') return '単独表示';
  if (spread === 'pair') return '見開き可';
  return null;
}

function badgeChips(badge: PageAttributeBadge | undefined): string[] {
  if (!badge) return [];
  const chips = [badge.typeLabel, spreadLabel(badge.spread), badge.hasChapter ? '章題' : null];
  return chips.filter((c): c is string => c !== null);
}

export function ViewerAttributeThumbItem({
  page,
  contentId,
  selected,
  badge,
  thumbFit,
  onToggle
}: Props) {
  const chips = badgeChips(badge);

  return (
    <button
      type='button'
      aria-pressed={selected}
      data-page={page}
      onClick={() => onToggle(page)}
      className={cn(
        'relative w-full aspect-square overflow-hidden rounded-xl border-2 border-transparent hover:ring-1 hover:ring-border-strong',
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-card border-primary'
      )}
    >
      <ViewerThumbImage
        src={api.getContentPageUrl(contentId, page, 'thumb')}
        alt={`ページ ${page}`}
        loading='lazy'
        className='w-full h-full'
        imgClassName={`w-full h-full ${thumbFit === 'contain' ? 'object-contain' : 'object-cover'}`}
      />
      <span className='absolute bottom-1 left-1 bg-on-art-scrim text-on-art-fg text-xs rounded-sm px-1 leading-none'>
        {page}
      </span>
      {badge && chips.length > 0 && (
        <div
          className={cn(
            'absolute top-1 left-1 flex flex-wrap gap-1',
            badge.source === 'cbz' && 'opacity-60'
          )}
          title={badge.source === 'cbz' ? 'cbz の ComicInfo 由来' : undefined}
        >
          {chips.map((c) => (
            <span
              key={c}
              className='bg-on-art-scrim text-on-art-fg rounded-sm text-[10px] px-1 leading-none'
            >
              {c}
            </span>
          ))}
        </div>
      )}
      {selected && (
        <div className='absolute top-1 right-1 rounded-full bg-on-art-scrim p-0.5'>
          <Check data-testid='attribute-selected-marker' className='size-3 text-on-art-fg' />
        </div>
      )}
    </button>
  );
}
