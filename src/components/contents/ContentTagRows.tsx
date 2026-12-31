import { cn } from '../../lib/utils';
import { Content } from '../../types/ui';
import { useTagLabel } from '../../hooks/useTagLabel';
import { Tag } from '../common/Tag';

interface ContentTagRowsProps {
  product: Content;
  /** クリエイタータグ行へ足すクラス（狭い幅で隠す等） */
  creatorRowClassName?: string;
  /** 作品タグ行へ足すクラス */
  tagRowClassName?: string;
}

// クリエイターを「ロール: 名前」のタグ文字列リストに変換
const toCreatorTags = (product: Content): string[] =>
  (product.creatorList ?? []).map((c) => `${c.roleName || c.roleId}: ${c.name}`);

const fadeMask = {
  maskImage: 'linear-gradient(to right, black calc(100% - 20px), transparent 100%)'
};
const Spacer = () => <span className='shrink-0 w-5' aria-hidden='true' />;

/** クリエイタータグ行 + 作品タグ行（空のときも invisible で高さを確保する） */
export function ContentTagRows({
  product,
  creatorRowClassName,
  tagRowClassName
}: ContentTagRowsProps) {
  const creatorTags = toCreatorTags(product);
  const tagLabel = useTagLabel();

  return (
    <>
      {/* クリエイター（青系タグ・行ごとに横スクロール）
          タグなし時も invisible でスペースを確保し、カード高さを統一する（VirtuosoGrid の高さ測定ズレ防止） */}
      <div
        className={cn(
          'flex gap-1 overflow-x-auto h-5.5 no-scrollbar',
          creatorTags.length === 0 && 'invisible',
          creatorRowClassName
        )}
        style={fadeMask}
      >
        {creatorTags.map((label) => (
          <Tag key={label} variant='accent'>
            {label}
          </Tag>
        ))}
        {creatorTags.length > 0 && <Spacer />}
      </div>

      {/* コンテンツタグ（グレー系タグ・行ごとに横スクロール）
          タグなし時も invisible でスペースを確保し、カード高さを統一する（VirtuosoGrid の高さ測定ズレ防止） */}
      <div
        className={cn(
          'flex gap-1 overflow-x-auto h-5.5 no-scrollbar',
          product.tags.length === 0 && 'invisible',
          tagRowClassName
        )}
        style={fadeMask}
      >
        {product.tags.map((tag) => (
          <Tag key={tag.id}>{tagLabel(tag)}</Tag>
        ))}
        {product.tags.length > 0 && <Spacer />}
      </div>
    </>
  );
}
