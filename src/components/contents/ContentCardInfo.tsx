import { Content } from '../../types/ui';
import { getAuthorLabel } from '../../utils/contentDisplay';
import { ContentTagRows } from './ContentTagRows';

interface ContentCardInfoProps {
  product: Content;
}

const fadeMask = {
  maskImage: 'linear-gradient(to right, black calc(100% - 20px), transparent 100%)'
};

export function ContentCardInfo({ product }: ContentCardInfoProps) {
  return (
    <div className='flex flex-col gap-1 min-w-0'>
      {/* タイトル + パブリッシャー（1セクションとしてまとめて横スクロール） */}
      <div className='overflow-x-auto no-scrollbar' style={fadeMask}>
        <div className='inline-block pr-5'>
          <p className='text-sm font-semibold whitespace-nowrap'>{product.title}</p>
          <p className='text-xs text-muted-foreground whitespace-nowrap h-[1.1rem]'>
            {getAuthorLabel(product)}
          </p>
        </div>
      </div>

      <ContentTagRows product={product} />
    </div>
  );
}
