import { Star } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useContentListMembership } from '../../hooks/useContentListMembership';
import { FavoriteStarButton } from '../common/FavoriteStarButton';

interface Props {
  contentId: number;
  /** 未指定なら on-art は 14、surface は people 側の既定 */
  size?: number;
  className?: string;
  /** on-art = 作品画像に重ねる（既定）/ surface = コンパクト行の面の上。描画は common/FavoriteStarButton に任せる */
  tone?: 'on-art' | 'surface';
}

/**
 * 作品のお気に入りトグル。カード / タイル / リスト行では右上のオーバーレイ（on-art）、
 * コンパクト行では右端の列（surface）に置く。
 *
 * surface は面（bg-card / 行のホバー面）の上なので、描画を common/FavoriteStarButton.tsx に任せる。
 * on-art は任意の写真の上に乗るため、ThumbnailBadges と同じ bg-black/60 の下地を自前で持つ。
 * どちらも伝播の扱いは同じ —
 * 親 <article> がクリックでもキー操作でも詳細ページへ遷移させるので、
 * click と keydown の**両方**で伝播を止める必要がある。
 * preventDefault は付けない（button のネイティブな Enter/Space → click 変換を残すため）。
 *
 * お気に入り状態は props で受け取らず**ここで直接ストアを購読する**。props で流すと
 * ContentCard / ContentRowShell の React.memo 比較関数を貫通できず全面書き換えになる
 * （favoritesStore が解いたのと同じ問題）。おかげで ContentList.tsx は無変更で済む。
 */
export function ContentFavoriteStarButton({ contentId, size, className, tone = 'on-art' }: Props) {
  const { isFavorite, toggleFavorite } = useContentListMembership(contentId);

  // 面の上（リスト / コンパクト行）。購読はここに残し、見た目と伝播制御は people 側へ
  if (tone === 'surface') {
    return (
      <FavoriteStarButton
        isFavorite={isFavorite}
        onToggle={toggleFavorite}
        size={size}
        className={className}
      />
    );
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.stopPropagation();
  };

  return (
    <button
      type='button'
      aria-pressed={isFavorite}
      aria-label={isFavorite ? 'お気に入りを解除' : 'お気に入りに追加'}
      onClick={(e) => {
        e.stopPropagation();
        toggleFavorite(!isFavorite);
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex items-center justify-center rounded-full bg-black/60 p-1 backdrop-blur-sm transition-colors',
        isFavorite ? 'text-on-art-accent' : 'text-on-art-fg/70 hover:text-on-art-fg',
        className
      )}
    >
      <Star size={size ?? 14} className={isFavorite ? 'fill-on-art-accent' : 'fill-transparent'} />
    </button>
  );
}
