import { cn } from '../../lib/utils';
import type {
  UploadTaskCounts,
  UploadTaskResult
} from '../../../server/helpers/uploadTasks/uploadTaskTypes';

const CHIPS: Array<{ value: UploadTaskResult; label: string }> = [
  { value: 'all', label: 'すべて' },
  { value: 'completed', label: '完了' },
  { value: 'failed', label: '失敗' },
  { value: 'cancelled', label: '取り消し' }
];

interface Props {
  value: UploadTaskResult;
  /** 履歴の結果別件数。失敗が 1 件以上あるときだけ「失敗」に件数を添える */
  counts: UploadTaskCounts;
  onChange: (value: UploadTaskResult) => void;
}

/** 履歴の結果フィルタ（すべて / 完了 / 失敗 / 取り消し）。選択中は primary-soft 面。狭いときは横スクロール */
export function HistoryResultChips({ value, counts, onChange }: Props) {
  return (
    <div
      role='radiogroup'
      aria-label='結果で絞り込む'
      className='flex max-w-full gap-1 overflow-x-auto'
    >
      {CHIPS.map((chip) => {
        const selected = chip.value === value;
        return (
          <button
            key={chip.value}
            type='button'
            role='radio'
            aria-checked={selected}
            onClick={() => onChange(chip.value)}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected
                ? 'bg-primary-soft text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            {chip.label}
            {chip.value === 'failed' && counts.failed > 0 && (
              <span className='tabular-nums text-destructive'>{counts.failed}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
