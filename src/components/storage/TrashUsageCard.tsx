import { Trash2 } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';

interface TrashUsageCardProps {
  trash: { bytes: number; count: number };
  onOpenTrash: () => void;
}

/**
 * ゴミ箱が占有している容量。
 * 論理削除は実ファイルを残すため、空にすればここぶんが空く。
 * 削除操作自体は既存の /trash に任せる（危険な削除 API をここに増やさない）。
 */
export function TrashUsageCard({ trash, onOpenTrash }: TrashUsageCardProps) {
  if (trash.count === 0) return null;

  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <div className='flex items-center justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='flex items-center gap-2 text-sm font-medium'>
            <Trash2 size={16} />
            ゴミ箱
          </h2>
          <p className='mt-1 text-xs text-muted-foreground'>
            {trash.count}件が削除待ちです。完全に削除すると {formatSize(trash.bytes)} 空きます
          </p>
        </div>
        <button
          type='button'
          onClick={onOpenTrash}
          className='shrink-0 rounded-sm border border-border px-3 py-1.5 text-xs hover:bg-accent'
        >
          ゴミ箱を開く
        </button>
      </div>
    </section>
  );
}
