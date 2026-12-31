import { SquareThumb } from '@/components/common/SquareThumb';
import { cn } from '@/lib/utils';
import type { FolderImportTargetDto } from '@/types/folderImport';
import { importTargetKey } from '@/utils/folderImport/importItemView';
import { KeyHint } from './KeyHint';

function sourceLabel({ contentId, collectedId, externalId }: FolderImportTargetDto): string {
  const source =
    contentId === null ? '採録' : collectedId === null ? '登録済みの作品' : '採録と作品';
  return externalId === null ? source : `${source} ・ ${externalId}`;
}

interface Props {
  choices: readonly FolderImportTargetDto[];
  /** いま選んでいる相手の鍵 */
  value: string | null;
  onChange: (key: string) => void;
  disabled: boolean;
}

/** 取り込む先の候補。数字キーでも選べる */
export function TargetChoiceList({ choices, value, onChange, disabled }: Props) {
  return (
    <div role='radiogroup' aria-label='候補' className='flex flex-col gap-2'>
      {choices.map((choice, index) => {
        const key = importTargetKey(choice);
        const isActive = key === value;
        return (
          <button
            key={key}
            type='button'
            role='radio'
            aria-checked={isActive}
            disabled={disabled}
            onClick={() => onChange(key)}
            className={cn(
              'flex items-center gap-3 rounded-lg border border-border p-2 text-left transition-colors disabled:pointer-events-none',
              isActive ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
            )}
          >
            {index < 9 && <KeyHint>{String(index + 1)}</KeyHint>}
            <SquareThumb
              src={choice.thumbnailUrl}
              alt=''
              className='size-14 shrink-0 rounded-sm'
              iconSize={20}
            />
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm font-semibold'>
                {choice.title ?? '削除された作品'}
              </span>
              <span className='block truncate text-xs font-medium'>
                {choice.ownerName ?? '持ち主の記録なし'}
              </span>
              <span className='block truncate text-[11px] font-medium text-muted-foreground'>
                {sourceLabel(choice)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
