import { Download, RefreshCw } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '@/components/ui/button';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import { waitingIdsText } from '@/utils/folderImport/waitingIdsText';
import { triggerBlobDownload } from '@/utils/triggerBlobDownload';
import { Eyebrow } from '../Eyebrow';

const PREVIEW_ROWS = 5;

interface Props {
  q: string;
  scanId: number | null;
  revision: number;
  busy: boolean;
  onRematch: () => void;
}

/** 採録待ちの進め方。ID を書き出して採録し、照合だけをやり直す */
export function WaitingPanel({ q, scanId, revision, busy, onRematch }: Props) {
  const { data, isLoading, error } = useLoaded(JSON.stringify([q, scanId, revision]), () =>
    api.getFolderImportWaitingIds({ q: q || undefined, scanId: scanId ?? undefined })
  );
  const rows = data ?? [];
  const handleExport = () =>
    triggerBlobDownload(new Blob([waitingIdsText(rows)], { type: 'text/plain' }), '採録待ち.txt');

  return (
    <section className='flex flex-col gap-3'>
      <p className='text-sm font-semibold'>ID は読めましたが、採録も登録済みの作品もありません</p>
      <p className='text-xs font-medium text-muted-foreground'>
        このままでは取り込みません。作品ページを採録してから、照合だけをやり直してください
      </p>
      {isLoading && <BrandSpinner size={16} className='text-muted-foreground' />}
      {error !== null && <p className='text-xs font-medium text-destructive'>{error}</p>}
      {rows.length > 0 && (
        <>
          <Button type='button' variant='outline' onClick={handleExport}>
            <Download size={16} />
            ID の一覧を書き出す（{rows.length.toLocaleString()} 件）
          </Button>
          <div className='flex flex-col gap-1'>
            <Eyebrow>書き出す内容</Eyebrow>
            <ul className='text-xs font-medium text-muted-foreground'>
              {rows.slice(0, PREVIEW_ROWS).map(({ externalId, url }) => (
                <li key={externalId} className='flex gap-2 py-0.5'>
                  <span className='shrink-0'>{externalId}</span>
                  <span className='truncate'>{url ?? ''}</span>
                </li>
              ))}
              {rows.length > PREVIEW_ROWS && (
                <li className='py-0.5'>ほか {(rows.length - PREVIEW_ROWS).toLocaleString()} 件</li>
              )}
            </ul>
          </div>
        </>
      )}
      <Button type='button' variant='outline' disabled={busy} onClick={onRematch}>
        <RefreshCw size={16} />
        照合だけやり直す
      </Button>
      <p className='text-xs font-medium text-muted-foreground'>
        配信終了などで採録できないものは、チェックを付けて新規登録へ回せます
      </p>
    </section>
  );
}
