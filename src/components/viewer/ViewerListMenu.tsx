import { ListChecks, Star, Plus, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FLOATING_ICON, FLOATING_HOVER } from './floatingMenuStyles';
import { ViewerSelectMenu } from './ViewerSelectMenu';
import { useContentLists } from '../../hooks/useContentLists';
import { useContentListMembership } from '../../hooks/useContentListMembership';
import { openCreateContentListDialog } from '../../utils/contentListDialogStore';

// whitespace-nowrap が無いとパネルが min-w のまま項目名を折り返す（実機で確認）
const ITEM = `flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-left text-xs ${FLOATING_HOVER}`;

interface Props {
  contentId: number;
}

/**
 * ビューアー上部バーの「マイリスト」メニュー。再生速度メニューと同じ
 * ViewerSelectMenu を使うので、**回転サーフェス内でも正しい向きで開く**。
 *
 * トップバーから下向きに開き、チェックを続けて付け外しできるよう閉じない
 * （placement='down' / closeOnSelect={false}）。
 *
 * 既存の「しおり」（ContentBookmark = ページ / 時刻 / 文字オフセット）とは別概念なので、
 * アイコンは Bookmark 系を避けて ListChecks / Star を使う。
 */
export function ViewerListMenu({ contentId }: Props) {
  const { ownLists } = useContentLists();
  const { listIds, isFavorite, toggle, toggleFavorite } = useContentListMembership(contentId);

  return (
    <ViewerSelectMenu
      placement='down'
      closeOnSelect={false}
      trigger={
        <button
          type='button'
          title='マイリスト'
          aria-label='マイリスト'
          className={`flex items-center rounded-lg px-2 py-1 ${FLOATING_ICON} ${FLOATING_HOVER}`}
        >
          <ListChecks className='size-5' />
        </button>
      }
    >
      <button
        type='button'
        className={cn(ITEM, isFavorite ? 'text-primary' : FLOATING_ICON)}
        aria-pressed={isFavorite}
        onClick={() => toggleFavorite(!isFavorite)}
      >
        <Star className={cn('size-3.5', isFavorite && 'fill-primary')} />
        お気に入り
      </button>
      {ownLists
        .filter((l) => !l.isSystem)
        .map((list) => {
          const included = listIds.has(list.id);
          return (
            <button
              key={list.id}
              type='button'
              className={cn(ITEM, included ? 'text-primary' : FLOATING_ICON)}
              aria-pressed={included}
              onClick={() => toggle(list.id, !included)}
            >
              <Check className={cn('size-3.5', !included && 'opacity-0')} aria-hidden />
              {list.name}
            </button>
          );
        })}
      <button
        type='button'
        className={cn(ITEM, FLOATING_ICON)}
        onClick={() => openCreateContentListDialog([contentId])}
      >
        <Plus className='size-3.5' />
        新しいリストを作成…
      </button>
    </ViewerSelectMenu>
  );
}
