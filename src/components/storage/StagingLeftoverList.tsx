import { formatSize } from '../../utils/fileUtils';
import type { StagingLeftover } from '../../services/api/storageApi';

interface StagingLeftoverListProps {
  items: StagingLeftover[];
  selectedIds: number[];
  onToggle: (contentId: number) => void;
}

const REASON_LABELS: Record<string, string> = {
  'no-content': '作品が存在しません',
  finalized: '取り込み済みの残り'
};

/** アップロード残骸の候補。進行中のものはサーバー側で除外済み */
export function StagingLeftoverList({ items, selectedIds, onToggle }: StagingLeftoverListProps) {
  return (
    <ul className='space-y-1'>
      {items.map((item) => (
        <li key={item.contentId}>
          <label className='flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-accent'>
            <input
              type='checkbox'
              checked={selectedIds.includes(item.contentId)}
              onChange={() => onToggle(item.contentId)}
              className='shrink-0'
            />
            <span className='min-w-0 flex-1'>
              <span className='block'>作品 ID {item.contentId}</span>
              <span className='block text-xs text-muted-foreground'>
                {REASON_LABELS[item.reason] ?? item.reason}
              </span>
            </span>
            <span className='shrink-0 tabular-nums text-muted-foreground'>
              {formatSize(item.bytes)}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
