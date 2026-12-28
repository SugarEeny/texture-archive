import { useRef } from 'react';
import { useResumeFilePicker } from '../../hooks/useResumeFilePicker';
import type { UploadJob } from '../../contexts/UploadQueueContext';
import type { FileSlot } from '../../utils/fileUtils';
import { Button } from '../ui/button';
import { COLLECTED_FILE_KIND_LABELS } from '../../utils/collected/collectedFileSetView';

/** 作品ファイル（採録の束）の一行表示。「作品ファイル（音声 2 本）」。呼び名と単位は kind の表から */
function collectedSlotLabel(slot: FileSlot): string | null {
  const c = slot.collectedFiles;
  if (!c) return null;
  const { label, unit } = COLLECTED_FILE_KIND_LABELS[c.kind];
  const amount = `${label} ${c.fileCount} ${unit}`;
  return `作品ファイル（${amount}）`;
}

export function AwaitingResumeRow({
  job,
  onDismiss,
  onAttach
}: {
  job: UploadJob;
  onDismiss: () => void;
  onAttach: (fileSlots: FileSlot[]) => void;
}) {
  const { mismatchError, allExpectedMetas, handleFiles } = useResumeFilePicker(job, onAttach);
  const inputRef = useRef<HTMLInputElement>(null);
  // 作品ファイルはサーバーの置き場にあるので、リロード後も選び直すものが無い。手元のファイルが
  // 1 件も無いジョブは「再開」でそのまま続ける（手元と混ざったジョブは選び直しの後、下の spread で
  // collectedFiles がそのまま残る）
  const collectedLabels = job.fileSlots.map(collectedSlotLabel).filter((l) => l !== null);
  const resumeWithoutFiles = allExpectedMetas.length === 0 && collectedLabels.length > 0;

  return (
    <li className='px-4 py-3 border-b border-border last:border-b-0'>
      <div className='text-sm font-medium truncate mb-1'>{job.contentTitle}</div>
      <div className='text-xs text-warning mb-1.5'>再開待ち</div>
      <ul className='text-xs text-muted-foreground mb-2 space-y-0.5 list-none p-0'>
        {allExpectedMetas.map((meta, i) => (
          <li key={i}>{meta.name}</li>
        ))}
        {collectedLabels.map((label, i) => (
          <li key={`collected-${i}`}>{label}</li>
        ))}
      </ul>
      {mismatchError && <div className='text-xs text-destructive mb-1.5'>{mismatchError}</div>}
      <input
        ref={inputRef}
        type='file'
        multiple
        className='hidden'
        data-testid={`resume-file-input-${job.id}`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) handleFiles(files);
        }}
      />
      <div className='flex gap-2 justify-end mt-2'>
        {resumeWithoutFiles ? (
          <Button
            variant='outline'
            size='sm'
            className='h-7 text-xs px-3'
            onClick={() => onAttach(job.fileSlots)}
          >
            再開
          </Button>
        ) : (
          <Button
            variant='outline'
            size='sm'
            className='h-7 text-xs px-3'
            onClick={() => inputRef.current?.click()}
          >
            ファイルを選択
          </Button>
        )}
        <Button
          variant='outline'
          size='sm'
          className='h-7 text-xs px-3'
          onClick={onDismiss}
          aria-label='破棄'
        >
          破棄
        </Button>
      </div>
    </li>
  );
}
