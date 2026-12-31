import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import { folderImportSampleUrl } from '@/services/api/folderImportApi';
import type { FolderImportItemDto } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import { importFilesLabel } from '@/utils/folderImport/importItemView';
import { importPathLabel } from '@/utils/folderImport/importScanSettings';
import { Eyebrow } from '../Eyebrow';
import { WarningNote } from '../WarningNote';
import { SampleThumb } from './SampleThumb';

interface Props {
  item: FolderImportItemDto;
  /** 走査や照合のたびに進む。進んだら読み直す */
  revision: number;
}

/** 元のファイル。見本の画像と、ページ順のファイル名 */
export function SourceFiles({ item, revision }: Props) {
  const [isListOpen, setIsListOpen] = useState(false);
  const { data, error, isLoading } = useLoaded(`item:${item.id}:${revision}`, () =>
    api.getFolderImportItem(item.id)
  );
  const files = data?.files ?? [];
  const sampleCount = data?.sampleCount ?? 0;
  const names = files.slice(0, 2).map((file) => file.name);
  const hidden = item.fileCount - files.length;

  return (
    <section className='flex flex-col gap-2'>
      <Eyebrow>元のファイル</Eyebrow>
      <div>
        <p className='text-sm font-semibold break-words'>{item.name}</p>
        <p className='text-xs font-medium break-words text-muted-foreground'>
          {importPathLabel(item.sourcePath)}
        </p>
      </div>
      {data !== null && !data.unchanged && (
        <WarningNote>
          スキャンの後にファイルが変わっています。スキャンし直してから取り込んでください
        </WarningNote>
      )}
      {error !== null && <p className='text-xs font-medium text-destructive'>{error}</p>}
      {(isLoading || sampleCount > 0) && (
        <div className='grid grid-cols-4 gap-2'>
          {isLoading && <SampleThumb src={null} alt='読み込み中' />}
          {Array.from({ length: sampleCount }, (_, index) => (
            <SampleThumb
              key={index}
              src={folderImportSampleUrl(item.id, index)}
              alt={files[index]?.name ?? `${index + 1} 枚目`}
            />
          ))}
        </div>
      )}
      <div className='flex items-center gap-2 text-xs font-medium text-muted-foreground'>
        <span className='min-w-0 flex-1 truncate'>
          {names.join(' ・ ')}
          {item.fileCount > names.length && names.length > 0 && ' ほか'}
        </span>
        <span className='shrink-0 tabular-nums'>
          {importFilesLabel(item.fileCount, item.totalBytes)}
        </span>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          aria-expanded={isListOpen}
          disabled={files.length === 0}
          onClick={() => setIsListOpen((open) => !open)}
        >
          一覧
        </Button>
      </div>
      {isListOpen && (
        <ol className='max-h-60 overflow-y-auto rounded-lg border border-border px-3 py-1 text-xs font-medium'>
          {files.map((file, index) => (
            <li key={`${index}:${file.name}`} className='flex gap-2 py-1'>
              <span className='min-w-0 flex-1 truncate'>{file.name}</span>
              <span className='shrink-0 tabular-nums text-muted-foreground'>
                {formatSize(file.size)}
              </span>
            </li>
          ))}
          {hidden > 0 && (
            <li className='py-1 text-muted-foreground'>ほか {hidden.toLocaleString()} 件</li>
          )}
        </ol>
      )}
    </section>
  );
}
