import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { SourceCleanupDto, SourceCompareMode } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import {
  cleanupTotals,
  confirmLines,
  SIZE_ONLY_RISK
} from '@/utils/folderImport/sourceCleanupView';
import { WarningNote } from '../WarningNote';
import { CleanupCompareField } from './CleanupCompareField';
import { CLEANUP_ROW, CleanupScanRow } from './CleanupScanRow';

const RULES = [
  '保存先と比べて、一致したものだけを消します。空になったフォルダも消します',
  '「同じ中身」で取り込まなかったファイルも、保存先と一致すれば一緒に消します',
  '「取り込まない」「飛ばす」にしたもの、未取り込みのもの、スキャンの対象外のファイルは残ります',
  '途中で止めても、後から続きを行えます'
];
const SNAPSHOT_WARNING = [
  '消したファイルは、このアプリからは戻せません',
  '移行元のスナップショットを取ってから始めてください'
];

interface Props {
  cleanup: SourceCleanupDto;
  selected: ReadonlySet<number>;
  compare: SourceCompareMode;
  /** ほかの処理が実行中 */
  busy: boolean;
  onToggle: (scanId: number) => void;
  onCompareChange: (compare: SourceCompareMode) => void;
  onStart: () => void;
}

/** 移行元の側の理由で消せない（消せないかもしれない）ときの案内 */
function RootProblem({ cleanup: { available, writeProblem } }: Pick<Props, 'cleanup'>) {
  if (!available) return <WarningNote>移行元のフォルダがつながっていません</WarningNote>;
  if (writeProblem === 'read-only') {
    return (
      <WarningNote>
        移行元が読み取り専用でつながれているため、始められません。compose の volumes
        の「:/import:ro」から「:ro」を外して、コンテナを作り直してください。片付けが終わったら「:ro」に戻せます
      </WarningNote>
    );
  }
  if (writeProblem === 'no-permission') {
    return (
      <WarningNote>
        移行元に書き込む権限が無いようです。このまま始めても、権限の無いファイルは消さずに残します
      </WarningNote>
    );
  }
  return null;
}

/** 元ファイルを消すフォルダを選び、確かめてから始める */
export function CleanupSelectPanel({
  cleanup,
  selected,
  compare,
  busy,
  onToggle,
  onCompareChange,
  onStart
}: Props) {
  const [isConfirming, setIsConfirming] = useState(false);
  const { scans } = cleanup;
  const isLocked = busy || !cleanup.available || cleanup.writeProblem === 'read-only';
  const { folders, count, bytes } = cleanupTotals(scans, selected);
  const handleConfirm = () => {
    setIsConfirming(false);
    onStart();
  };
  return (
    <div className='flex flex-col gap-4'>
      <RootProblem cleanup={cleanup} />
      <ul className='list-disc pl-4 text-xs font-medium text-muted-foreground'>
        {RULES.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <WarningNote>
        消したファイルは、アプリからは戻せません。始める前に、移行元のスナップショットを取ってください。スナップショットがある間は、空き容量は増えません
      </WarningNote>
      {scans.length === 0 ? (
        <p className='py-8 text-sm text-muted-foreground'>まだスキャンしたフォルダがありません</p>
      ) : (
        <div>
          <div
            aria-hidden
            className={cn(
              CLEANUP_ROW,
              'border-b border-border py-2 text-[11px] leading-3.5 font-bold text-muted-foreground max-sm:hidden'
            )}
          >
            <span className='col-start-2'>スキャンしたフォルダ</span>
            <span className='text-right'>消せる件数</span>
            <span className='text-right'>容量</span>
            <span className='text-right'>消去済み</span>
            <span className='text-right'>未取り込み</span>
          </div>
          <ul aria-label='スキャンしたフォルダ'>
            {scans.map((scan) => (
              <CleanupScanRow
                key={scan.scanId}
                scan={scan}
                checked={selected.has(scan.scanId)}
                disabled={isLocked}
                onToggle={onToggle}
              />
            ))}
          </ul>
        </div>
      )}
      <CleanupCompareField value={compare} onChange={onCompareChange} disabled={isLocked} />
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:flex-col max-sm:items-stretch'>
        <p className='min-w-0 flex-1 text-xs font-medium tabular-nums text-muted-foreground'>
          {count === 0
            ? '小さなフォルダで試してから広げるのがおすすめです'
            : `選択中: ${folders.toLocaleString()} フォルダ ・ ${count.toLocaleString()} 件 ・ ${formatSize(bytes)}`}
        </p>
        <Button
          type='button'
          variant='destructive'
          size='lg'
          disabled={isLocked || count === 0}
          onClick={() => setIsConfirming(true)}
        >
          <Trash2 size={16} />
          選んだ元ファイルを消す
        </Button>
      </div>
      <DestructiveConfirmDialog
        open={isConfirming}
        heading='元ファイルを消しますか？'
        body={confirmLines(scans, selected, compare)}
        warning={compare === 'full' ? SNAPSHOT_WARNING : [...SNAPSHOT_WARNING, SIZE_ONLY_RISK]}
        confirmLabel='元ファイルを消す'
        onConfirm={handleConfirm}
        onCancel={() => setIsConfirming(false)}
      />
    </div>
  );
}
