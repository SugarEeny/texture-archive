import { Download, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { FolderImportRunDto, FolderImportRunFailure } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import { runFailuresText, runHeadline } from '@/utils/folderImport/importRunView';
import { triggerBlobDownload } from '@/utils/triggerBlobDownload';

const VISIBLE_FAILURES = 50;

interface Props {
  run: FolderImportRunDto;
  failures: readonly FolderImportRunFailure[];
  busy: boolean;
  onResume: () => void;
  onDiscard: () => void;
  onRetry: () => void;
  onScanAnother: () => void;
}

/** 終わった（途中で止まった）取り込みの結果。残りの再開と、失敗した件の再試行もここから */
export function ImportResultPanel({
  run,
  failures,
  busy,
  onResume,
  onDiscard,
  onRetry,
  onScanAnother
}: Props) {
  const { badge, title, reason } = runHeadline(run);
  const hasRemainder = run.remaining > 0;
  const handleExport = () =>
    triggerBlobDownload(
      new Blob([runFailuresText(failures)], { type: 'text/plain' }),
      '取り込みの失敗.txt'
    );
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium'>
          {badge}
        </span>
        <h2 className='text-base font-semibold'>{title}</h2>
        <span className='ml-auto text-sm tabular-nums text-muted-foreground'>
          {formatSize(run.doneBytes)}
        </span>
      </div>
      {reason !== null && <p className='text-xs font-medium text-destructive'>{reason}</p>}
      {hasRemainder && (
        <div className='flex flex-wrap gap-2'>
          <Button type='button' size='lg' disabled={busy} onClick={onResume}>
            残り {run.remaining.toLocaleString()} 件を再開する
          </Button>
          <Button type='button' variant='outline' size='lg' disabled={busy} onClick={onDiscard}>
            残りをやめて選び直す
          </Button>
        </div>
      )}
      {run.done > 0 && (
        <div className='flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4'>
          <div className='min-w-0 flex-1 basis-60'>
            <p className='text-sm font-semibold'>取り込んだ元ファイルは、後から消せます</p>
            <p className='text-xs font-medium text-muted-foreground'>
              保存先と比べて、一致したものだけを消します。今すぐでなくてもかまいません
            </p>
          </div>
          <Button asChild variant='outline' size='lg'>
            <Link to='/inbox/folders/cleanup'>
              <Trash2 size={16} />
              元ファイルの片付けへ
            </Link>
          </Button>
        </div>
      )}
      {failures.length > 0 && (
        <section className='flex flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <h3 className='text-base font-semibold'>
              失敗した {failures.length.toLocaleString()} 件
            </h3>
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='ml-auto'
              onClick={handleExport}
            >
              <Download size={16} />
              理由の一覧を書き出す
            </Button>
          </div>
          <ul>
            {failures.slice(0, VISIBLE_FAILURES).map(({ id, sourcePath, message }) => (
              <li
                key={id}
                className='flex min-h-11 items-center gap-3 border-b border-border py-2 max-sm:flex-col max-sm:items-start max-sm:gap-1'
              >
                <span className='min-w-0 flex-1 text-sm font-semibold break-all'>{sourcePath}</span>
                <span className='text-xs font-medium text-destructive sm:max-w-1/2'>{message}</span>
              </li>
            ))}
          </ul>
          {failures.length > VISIBLE_FAILURES && (
            <p className='text-xs font-medium text-muted-foreground'>
              ほか {(failures.length - VISIBLE_FAILURES).toLocaleString()} 件
            </p>
          )}
        </section>
      )}
      <div className='flex flex-wrap gap-2'>
        <Button type='button' variant='outline' size='lg' onClick={onScanAnother}>
          別のフォルダをスキャンする
        </Button>
        <Button asChild variant='outline' size='lg'>
          <Link to='/contents'>作品一覧を見る</Link>
        </Button>
        {failures.length > 0 && !hasRemainder && (
          <Button type='button' size='lg' className='sm:ml-auto' disabled={busy} onClick={onRetry}>
            失敗した {failures.length.toLocaleString()} 件だけ再試行
          </Button>
        )}
      </div>
    </div>
  );
}
