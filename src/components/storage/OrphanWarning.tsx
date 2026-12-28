import { TriangleAlert } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';
import type { OrphanEntry } from '../../services/api/storageApi';

interface OrphanWarningProps {
  orphans: { items: OrphanEntry[]; bytes: number; truncated: boolean };
}

/**
 * DB に対応する作品が無いディレクトリ。
 * 実データの可能性があるため削除ボタンは置かず、場所の提示だけに留める。
 */
export function OrphanWarning({ orphans }: OrphanWarningProps) {
  if (orphans.items.length === 0) return null;

  return (
    <section className='rounded-lg border border-warning/50 bg-card p-4'>
      <h2 className='flex items-center gap-2 text-sm font-medium'>
        <TriangleAlert size={16} className='text-warning' />
        管理外のファイル
      </h2>
      <p className='mt-1 text-xs text-muted-foreground'>
        作品として登録されていないディレクトリです（合計 {formatSize(orphans.bytes)}）。
        中身を確認してから手動で削除してください。
        {orphans.truncated && ' 件数が多いため一部のみ表示しています。'}
      </p>

      <ul className='mt-3 space-y-1'>
        {orphans.items.map((item) => (
          <li key={item.path} className='flex items-center gap-3 text-xs'>
            <code className='min-w-0 flex-1 truncate text-muted-foreground'>{item.path}</code>
            <span className='shrink-0 tabular-nums text-muted-foreground'>
              {formatSize(item.bytes)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
