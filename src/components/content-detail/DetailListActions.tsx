import { Star, ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent
} from '@/components/ui/dropdown-menu';
import { useContentListMembership } from '../../hooks/useContentListMembership';
import { ContentListDropdownItems } from '../contents/ContentListDropdownItems';

/**
 * 詳細ページのお気に入り★。
 *
 * カードの★（ContentFavoriteStarButton）と同じストアを見るので、ここで付けて一覧へ戻れば
 * 再取得なしで反映される（一覧レスポンスに所属を載せていないのはそのため）。
 *
 * 見出しの右端に置くので既定はアイコンだけ。文字を出す場所では `withLabel` を渡す。
 */
export function DetailFavoriteButton({
  contentId,
  withLabel
}: {
  contentId: number;
  withLabel?: boolean;
}) {
  const { isFavorite, toggleFavorite } = useContentListMembership(contentId);
  const label = isFavorite ? 'お気に入り済み' : 'お気に入り';

  return (
    <Button
      variant='ghost'
      size={withLabel ? 'lg' : 'icon'}
      className={withLabel ? 'gap-2' : 'rounded-full'}
      aria-pressed={isFavorite}
      aria-label={withLabel ? undefined : label}
      title={withLabel ? undefined : label}
      onClick={() => toggleFavorite(!isFavorite)}
    >
      <Star className={`size-4 ${isFavorite ? 'fill-primary text-primary' : ''}`} />
      {withLabel && label}
    </Button>
  );
}

/**
 * マイリストへの追加。
 *
 * カードは右クリックメニューだが、詳細ページには右クリック導線が無いので DropdownMenu を使う。
 * レールのアイコン行に置くので既定はアイコンだけ。
 */
export function DetailListMenuButton({
  contentId,
  withLabel
}: {
  contentId: number;
  withLabel?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant='outline'
          size={withLabel ? 'lg' : 'icon'}
          className={withLabel ? 'gap-2' : undefined}
          aria-label={withLabel ? undefined : 'マイリスト'}
          title={withLabel ? undefined : 'マイリスト'}
        >
          <ListChecks className='size-4' />
          {withLabel && 'マイリスト'}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start'>
        <ContentListDropdownItems contentIds={[contentId]} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
