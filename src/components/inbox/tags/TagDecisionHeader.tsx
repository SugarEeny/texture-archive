import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import { tagCountsLabel } from '../../../utils/tagInbox/tagInboxView';
import { PlatformPills } from './TagRowBody';

interface Props {
  items: readonly TagInboxItem[];
  bulk: boolean;
  /** まとめたときに名前を並べる。分けるときは、分けた結果の一覧があるので出さない */
  showNames: boolean;
  platformNames: ReadonlyMap<number, string>;
}

/** まとめて選んだタグの名前を並べる上限 */
const NAMES_SHOWN = 6;

/** 右パネルの見出し。1 つのタグなら名前と件数、まとめたときは数と名前の一覧 */
export function TagDecisionHeader({ items, bulk, showNames, platformNames }: Props) {
  if (!bulk) {
    return (
      <div className='flex flex-col gap-1'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='min-w-0 text-base font-semibold wrap-anywhere'>{items[0].name}</h2>
          <PlatformPills ids={items[0].platformIds} platformNames={platformNames} />
        </div>
        <p className='text-xs font-medium tabular-nums text-muted-foreground'>
          {tagCountsLabel(items[0])}
        </p>
      </div>
    );
  }
  return (
    <div className='flex flex-col gap-2'>
      <h2 className='text-base font-semibold'>
        {items.length.toLocaleString()} 件をまとめて決める
      </h2>
      {showNames && (
        <ul className='flex flex-col text-sm'>
          {items.slice(0, NAMES_SHOWN).map((item) => (
            <li key={item.name} className='flex min-w-0 items-center gap-3 py-1'>
              <span className='min-w-0 flex-1 truncate'>{item.name}</span>
              <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
                作品 {item.workCount.toLocaleString()} 件
              </span>
            </li>
          ))}
        </ul>
      )}
      {showNames && items.length > NAMES_SHOWN && (
        <p className='text-xs text-muted-foreground'>
          ほか {(items.length - NAMES_SHOWN).toLocaleString()} 件
        </p>
      )}
    </div>
  );
}
