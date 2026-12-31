import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { KeptSourceDto } from '@/types/folderImport';
import { keptReasonOptions, keptSourcesText } from '@/utils/folderImport/sourceCleanupView';
import { triggerBlobDownload } from '@/utils/triggerBlobDownload';
import { ChoiceChips } from '../ChoiceChips';

/** 一度に足す行の数 */
const PAGE = 50;

/** 確かめて、元ファイルを消さなかった件と、その理由 */
export function KeptSourceList({ rows }: { rows: readonly KeptSourceDto[] }) {
  const [reason, setReason] = useState('');
  const [limit, setLimit] = useState(PAGE);
  if (rows.length === 0) return null;

  const options = keptReasonOptions(rows);
  // 取り直して理由が無くなっていたら、すべてに戻す
  const current = options.some(({ value }) => value === reason) ? reason : '';
  const shown = current === '' ? rows : rows.filter((row) => row.reason === current);
  const rest = shown.length - limit;
  const handleReason = (next: string) => {
    setReason(next);
    setLimit(PAGE);
  };
  const handleExport = () =>
    triggerBlobDownload(
      new Blob([keptSourcesText(shown)], { type: 'text/plain' }),
      '消さなかった元ファイル.txt'
    );
  return (
    <section className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <h2 className='text-base font-semibold'>消さなかった {rows.length.toLocaleString()} 件</h2>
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
      <ChoiceChips label='理由' value={current} options={options} onChange={handleReason} />
      <ul>
        {shown.slice(0, limit).map(({ id, sourcePath, reason: message }) => (
          <li
            key={id}
            className='flex min-h-11 items-center gap-3 border-b border-border py-2 max-sm:flex-col max-sm:items-start max-sm:gap-1'
          >
            <span className='min-w-0 flex-1 text-sm font-semibold break-all'>{sourcePath}</span>
            <span className='text-xs font-medium text-destructive sm:max-w-1/2'>{message}</span>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <Button
          type='button'
          variant='outline'
          className='self-start'
          onClick={() => setLimit(limit + PAGE)}
        >
          続きを表示（あと {rest.toLocaleString()} 件）
        </Button>
      )}
    </section>
  );
}
