import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FolderImportCountsDto, FolderImportFilterKind } from '@/types/folderImport';
import { MatchKindTabs } from './MatchKindTabs';

interface Props {
  kind: FolderImportFilterKind;
  counts: FolderImportCountsDto | null;
  onKindChange: (kind: FolderImportFilterKind) => void;
  /** 1 つの走査だけを見ているとき、そのフォルダ */
  scanLabel: string | null;
  onClearScan: () => void;
  proceedLabel: string;
  onProceed: () => void;
  onRematch: () => void;
  busy: boolean;
  /** SP では「取り込みの確認へ」を画面の下に出すので、ここには置かない */
  narrow: boolean;
}

/** 照合の確認の上の帯。区分の切り替えと、次へ進む操作 */
export function MatchHeader({
  kind,
  counts,
  onKindChange,
  scanLabel,
  onClearScan,
  proceedLabel,
  onProceed,
  onRematch,
  busy,
  narrow
}: Props) {
  return (
    <>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='min-w-0 flex-1'>
          <MatchKindTabs kind={kind} counts={counts} onChange={onKindChange} />
        </div>
        {!narrow && (
          <>
            <Button type='button' variant='outline' disabled={busy} onClick={onRematch}>
              <RefreshCw size={16} />
              照合だけやり直す
            </Button>
            <Button type='button' variant='outline' disabled={busy} onClick={onProceed}>
              {proceedLabel}
            </Button>
          </>
        )}
      </div>
      {scanLabel !== null && (
        <p className='flex items-center gap-1 text-xs font-medium'>
          {scanLabel} だけを表示しています
          <Button type='button' variant='ghost' size='sm' onClick={onClearScan}>
            <X size={14} />
            すべてのフォルダを見る
          </Button>
        </p>
      )}
    </>
  );
}
