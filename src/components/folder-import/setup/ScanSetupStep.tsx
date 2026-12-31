import { useState } from 'react';
import { FolderX, ScanSearch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FolderImportSettings, FolderImportStatusDto } from '@/types/folderImport';
import {
  draftForFolder,
  importPathLabel,
  INITIAL_SCAN_DRAFT,
  toScanSettings,
  type ImportScanDraft
} from '@/utils/folderImport/importScanSettings';
import { Eyebrow } from '../Eyebrow';
import { ImportFolderTree } from './ImportFolderTree';
import { ImportNameSample } from './ImportNameSample';
import { ImportScanForm } from './ImportScanForm';
import { ImportScanHistory } from './ImportScanHistory';

const ROOT_MESSAGES: Record<string, string> = {
  missing:
    'compose の volumes に「移行元の場所:/import:ro」の 1 行を足して、コンテナを作り直してください',
  'overlaps-data':
    '移行元が、作品のデータの置き場所と重なっています。別のフォルダをつないでください'
};

interface Props {
  status: FolderImportStatusDto;
  /** 走査・照合・取り込みのどれかが走っている間は始められない */
  busy: boolean;
  onScan: (settings: FolderImportSettings) => void;
  onOpenScan: (scanId: number) => void;
}

/** 1. 走査の設定。フォルダと読み方を選んで走査を始める（走査はファイルを変更しない） */
export function ScanSetupStep({ status, busy, onScan, onOpenScan }: Props) {
  const { root, scans } = status;
  const [draft, setDraft] = useState<ImportScanDraft>(() =>
    draftForFolder(scans, '', INITIAL_SCAN_DRAFT)
  );
  const settings = toScanSettings(draft);
  const isScanned = scans.some((scan) => scan.rootPath === draft.rootPath);

  if (!root.available) {
    return (
      <div className='flex flex-col gap-8'>
        <div className='flex flex-col items-center gap-2 py-16 text-center'>
          <FolderX size={28} strokeWidth={1.5} className='text-muted-foreground' />
          <p className='text-sm font-semibold'>移行元のフォルダがつながっていません</p>
          <p className='text-xs font-medium text-muted-foreground'>
            {ROOT_MESSAGES[root.reason] ?? root.reason}
          </p>
        </div>
        <ImportScanHistory scans={scans} onOpen={onOpenScan} />
      </div>
    );
  }

  return (
    <div className='flex gap-6 max-lg:flex-col'>
      <section className='flex shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 lg:sticky lg:top-0 lg:max-h-full lg:w-80 lg:self-start lg:overflow-y-auto max-lg:max-h-72 max-lg:overflow-y-auto'>
        <Eyebrow>移行元フォルダ{root.writable ? '' : '（読み取り専用）'}</Eyebrow>
        <ImportFolderTree
          selected={draft.rootPath}
          onSelect={(rootPath) => setDraft((prev) => draftForFolder(scans, rootPath, prev))}
        />
      </section>
      <div className='flex min-w-0 flex-1 flex-col gap-6'>
        <div className='flex flex-col gap-1'>
          <h2 className='truncate text-base font-semibold'>{importPathLabel(draft.rootPath)}</h2>
          <p className='text-xs font-medium text-muted-foreground'>
            この下のファイルをすべてスキャンします。スキャンだけではファイルを変更しません
          </p>
        </div>
        <ImportScanForm
          draft={draft}
          onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
          disabled={busy}
        />
        <ImportNameSample settings={settings} />
        <Button
          type='button'
          size='lg'
          className='self-end max-sm:self-stretch'
          disabled={busy || settings === null}
          onClick={() => settings !== null && onScan(settings)}
        >
          <ScanSearch size={16} />
          {isScanned ? 'このフォルダをもう一度スキャンする' : 'このフォルダをスキャンする'}
        </Button>
        <ImportScanHistory scans={scans} onOpen={onOpenScan} />
      </div>
    </div>
  );
}
