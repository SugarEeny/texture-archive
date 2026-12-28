import { Content } from '../../types/ui';
import { getAuthorLabel } from '../../utils/contentDisplay';

interface ContentRowTitleProps {
  product: Content;
}

/**
 * リスト行のタイトル + 作者。行の article が `@container` を持つ前提で、
 * 狭い幅（`@max-[560px]:`）ではタイトルを 2 行へ折り返し、作者の後ろにプラットフォーム名を足す。
 *
 * - PC: ContentCardInfo のタイトル部と同じ（1 行・横スクロール・右端フェード）
 * - 狭い幅: 2 行分の高さ（h-10）を常に確保する（VirtuosoGrid の等高前提）。フェードは外す
 */
export function ContentRowTitle({ product }: ContentRowTitleProps) {
  const author = getAuthorLabel(product);
  const platform = product.platformName;

  return (
    <div
      data-testid='row-title'
      className='overflow-x-auto no-scrollbar [mask-image:linear-gradient(to_right,black_calc(100%_-_20px),transparent_100%)] @max-[560px]:overflow-hidden @max-[560px]:[mask-image:none]'
    >
      <div className='inline-block pr-5 @max-[560px]:block @max-[560px]:pr-0'>
        <p className='text-sm font-semibold whitespace-nowrap @max-[560px]:h-10 @max-[560px]:whitespace-normal @max-[560px]:line-clamp-2'>
          {product.title}
        </p>
        <p
          data-testid='row-title-author'
          className='text-xs text-muted-foreground whitespace-nowrap h-[1.1rem] @max-[560px]:truncate'
        >
          {author}
          {platform && (
            <span data-testid='row-title-platform' className='hidden @max-[560px]:inline'>
              {author ? ` · ${platform}` : platform}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
