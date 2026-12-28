import { HardDrive, RefreshCw } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';
import { formatScannedAt, toPercent } from '../../utils/storageUsage';
import type { DiskUsage } from '../../services/api/storageApi';

interface DiskSummaryCardProps {
  disk: DiskUsage | null;
  dataTotal: number;
  scannedAt: string | null;
  busy: boolean;
  onRescan: () => void;
}

/** ディスク全体の空き容量と、この texture-archive が使っている量 */
export function DiskSummaryCard({
  disk,
  dataTotal,
  scannedAt,
  busy,
  onRescan
}: DiskSummaryCardProps) {
  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <div className='mb-3 flex items-center justify-between gap-2'>
        <h2 className='flex items-center gap-2 text-sm font-medium'>
          <HardDrive size={16} />
          ディスク
          {disk && (
            <span className='text-xs font-normal text-muted-foreground'>
              {`全 ${formatSize(disk.total)}`}
            </span>
          )}
        </h2>
        <div className='flex items-center gap-2'>
          {scannedAt && (
            <span className='text-xs text-muted-foreground'>{formatScannedAt(scannedAt)}</span>
          )}
          <button
            type='button'
            onClick={onRescan}
            disabled={busy}
            className='flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-xs hover:bg-accent disabled:opacity-50'
          >
            <RefreshCw size={13} className={busy ? 'animate-spin' : undefined} />
            再スキャン
          </button>
        </div>
      </div>

      {disk ? (
        <>
          <div className='mb-2 flex h-2.5 w-full overflow-hidden rounded-full bg-muted'>
            <div className='bg-sky-500' style={{ width: `${toPercent(dataTotal, disk.total)}%` }} />
            <div
              className='bg-slate-400'
              style={{ width: `${toPercent(disk.used - dataTotal, disk.total)}%` }}
            />
          </div>
          {/* 凡例はバーの 3 領域と 1:1 で対応させる（色ドットの並び順もバーと同じ） */}
          <dl className='grid grid-cols-3 gap-2 text-sm'>
            <Stat
              label='TextureArchive の使用量'
              value={formatSize(dataTotal)}
              colorClass='bg-sky-500'
            />
            <Stat
              label='他のデータ'
              value={formatSize(Math.max(0, disk.used - dataTotal))}
              colorClass='bg-slate-400'
            />
            <Stat
              label='空き'
              value={formatSize(disk.free)}
              colorClass='bg-muted border border-border'
            />
          </dl>
        </>
      ) : (
        <p className='text-sm text-muted-foreground'>
          ディスク情報を取得できませんでした（TextureArchive の使用量: {formatSize(dataTotal)}）
        </p>
      )}
    </section>
  );
}

function Stat({ label, value, colorClass }: { label: string; value: string; colorClass: string }) {
  return (
    <div>
      <dt className='flex items-center gap-1.5 text-xs text-muted-foreground'>
        <span className={`h-2 w-2 shrink-0 rounded-full ${colorClass}`} />
        {label}
      </dt>
      <dd className='tabular-nums'>{value}</dd>
    </div>
  );
}
