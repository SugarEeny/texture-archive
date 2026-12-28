import { ChevronDown, ChevronRight } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { formatSize } from '../../utils/fileUtils';
import { audioTrackTitle } from '../../utils/audioTrackLabel';
import { fileDisplayName } from '../../utils/fileDisplayName';
import type { DownloadTarget } from '../../utils/downloadTargets';
import type { TargetCheckState } from '../../hooks/useDownloadSelection';

interface Props {
  target: DownloadTarget;
  checkState: TargetCheckState;
  expanded: boolean;
  onToggleExpanded: () => void;
  onToggleTarget: () => void;
  onToggleFile: (fileIndex: number) => void;
  isFileChecked: (fileIndex: number) => boolean;
  selectedCount: number;
  isAudio: boolean;
}

/** 選択ぶんではなく対象全体のサイズ。行の規模感を出すための表示 */
function targetSize(target: DownloadTarget): string | null {
  const known = target.files.filter((f) => f.fileSize != null);
  if (known.length === 0) return null;
  return formatSize(known.reduce((sum, f) => sum + (f.fileSize ?? 0), 0));
}

export function DownloadTargetRow({
  target,
  checkState,
  expanded,
  onToggleExpanded,
  onToggleTarget,
  onToggleFile,
  isFileChecked,
  selectedCount,
  isAudio
}: Props) {
  const size = targetSize(target);
  const ChevronIcon = expanded ? ChevronDown : ChevronRight;

  return (
    <div className='rounded-lg border border-border'>
      <div className='flex items-center gap-2 p-3'>
        <Checkbox
          id={`dl-target-${target.contentId}`}
          checked={checkState === 'all' ? true : checkState === 'partial' ? 'indeterminate' : false}
          // ui/checkbox は編集禁止なので、indeterminate の塗りは呼び出し側で足す
          // （既定では data-[state=checked] にしか背景が付かず、partial が未選択と見分けられない）
          className='data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary/40 data-[state=indeterminate]:text-primary-foreground'
          onCheckedChange={onToggleTarget}
        />
        <label
          htmlFor={`dl-target-${target.contentId}`}
          className='text-sm font-medium cursor-pointer grow truncate'
        >
          {target.label}
        </label>
        <span className='text-[11px] text-muted-foreground shrink-0'>
          {checkState === 'partial'
            ? `${selectedCount}/${target.files.length}`
            : target.files.length}
          件{size ? ` / ${size}` : ''}
        </span>
        <button
          type='button'
          aria-label={expanded ? 'ファイル一覧を閉じる' : 'ファイル一覧を開く'}
          aria-expanded={expanded}
          onClick={onToggleExpanded}
          className='p-1 rounded-sm hover:bg-accent shrink-0'
        >
          <ChevronIcon className='size-4 text-muted-foreground' />
        </button>
      </div>

      {expanded && (
        <ul className='px-3 pb-3 space-y-1'>
          {target.files.map((file) => (
            <li key={file.fileIndex} className='flex items-center gap-2 pl-6'>
              <Checkbox
                id={`dl-file-${target.contentId}-${file.fileIndex}`}
                checked={isFileChecked(file.fileIndex)}
                onCheckedChange={() => onToggleFile(file.fileIndex)}
              />
              <label
                htmlFor={`dl-file-${target.contentId}-${file.fileIndex}`}
                className='text-xs cursor-pointer grow truncate'
                title={file.fileName ?? undefined}
              >
                {isAudio ? audioTrackTitle(file) : fileDisplayName(file)}
              </label>
              {file.fileSize != null && (
                <span className='text-[11px] text-muted-foreground shrink-0'>
                  {formatSize(file.fileSize)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
