import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '@/components/ui/button';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import { taskProgressPercent } from '@/utils/backgroundTaskLabel';

interface Props {
  task: TaskSnapshot;
  onCancel: () => void;
}

/** 走査・照合・取り込みなどが走っている間、どの段階でも上に出す細い帯 */
export function ImportTaskStrip({ task, onCancel }: Props) {
  const { label, done, total, detail } = task;
  const percent = taskProgressPercent(done, total);
  return (
    <div
      role='status'
      className='flex items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium max-sm:flex-wrap'
    >
      {/* 数字が変わらない段階（結果の保存など）でも、動いていると分かるようにする */}
      <BrandSpinner size={16} className='text-muted-foreground' />
      <span className='shrink-0 font-semibold max-sm:flex-1'>{label}をしています</span>
      {/* 狭い画面では、数字が切れないよう 2 行目へ送る */}
      <span className='min-w-0 flex-1 truncate text-muted-foreground max-sm:order-last max-sm:basis-full max-sm:whitespace-normal max-sm:empty:hidden'>
        {detail}
      </span>
      {percent !== null && <span className='shrink-0 tabular-nums'>{percent}%</span>}
      <Button type='button' variant='outline' size='sm' onClick={onCancel}>
        中止
      </Button>
    </div>
  );
}
