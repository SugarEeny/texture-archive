import { AdultTag } from '@/components/common/AdultTag';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterRowIcon } from '@/components/master/MasterRowIcon';
import { TagImage } from '@/components/tags/TagImage';
import { ItemDescription, ItemTitle } from '@/components/ui/item';
import type { TagDetail } from '@/services/api';

interface Props {
  tag: TagDetail;
  categoryName: string;
  onOpen: () => void;
}

/**
 * タグのマスタ一覧の 1 行。仮想スクロール（`MasterVirtualItemList`）で並べるので、**どの行も同じ高さにする**:
 * R18 の印は名前の行の高さを押し広げず、説明は折り返さない。
 */
export function TagMasterRow({ tag, categoryName, onOpen }: Props) {
  return (
    <MasterItem
      onOpen={onOpen}
      // 描く行は見えている分だけなので、描画の省略は要らない（高さの測り間違いのもとになる）
      className='[content-visibility:visible]'
      leading={
        <MasterRowIcon>
          <TagImage tagId={tag.id} iconPath={tag.iconPath} className='size-full rounded-none' />
        </MasterRowIcon>
      }
    >
      <ItemTitle className='max-w-full'>
        <span className='min-w-0 truncate'>{tag.name}</span>
        {tag.adult && <AdultTag className='-my-1' />}
      </ItemTitle>
      <ItemDescription className='line-clamp-1'>
        {categoryName}
        {'　'}
        {tag.contentCount ?? 0}件
      </ItemDescription>
    </MasterItem>
  );
}
