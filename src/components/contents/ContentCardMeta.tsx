import { Content } from '../../types/ui';
import { ContentMetaSidebar } from '../common/ContentMetaSidebar';

interface ContentCardMetaProps {
  product: Content;
  /** ゴミ箱では下端を追加日でなく削除日にする */
  isTrash?: boolean;
  /** サイドバー root へ合流させるクラス（リスト行の狭い幅で隠す等） */
  className?: string;
}

export function ContentCardMeta({ product, isTrash, className }: ContentCardMetaProps) {
  const subscriptionTier =
    product.platformType === 'subscription' ? product.subscriptionTier : undefined;
  return (
    <ContentMetaSidebar
      platformName={product.platformName || undefined}
      price={product.price}
      currency={product.currency}
      subscriptionTier={subscriptionTier}
      score={product.rating}
      addedAt={product.createdAt}
      deletedAt={isTrash ? product.deletedAt : null}
      className={className}
    />
  );
}
