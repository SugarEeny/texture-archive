import { Button } from '@/components/ui/button';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import type { KeptSourceDto } from '@/types/folderImport';
import { cleanupHeadline } from '@/utils/folderImport/sourceCleanupView';
import { KeptSourceList } from './KeptSourceList';

interface Props {
  task: TaskSnapshot;
  kept: readonly KeptSourceDto[];
  /** 途中で止まったときの、まだ確かめていない件数。続けられなければ 0 */
  remaining: number;
  busy: boolean;
  onResume: () => void;
  onBack: () => void;
}

/** 片付けが終わった（途中で止まった）ときの結果 */
export function CleanupResultPanel({ task, kept, remaining, busy, onResume, onBack }: Props) {
  const { badge, title, deletedLabel, reason } = cleanupHeadline(task);
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='inline-flex h-5.5 items-center rounded-full bg-muted px-2 text-[11px] font-medium'>
          {badge}
        </span>
        <h2 className='text-base font-semibold'>{title}</h2>
        <span className='ml-auto text-sm tabular-nums text-muted-foreground'>{deletedLabel}</span>
      </div>
      {reason !== null && (
        <p role='alert' className='text-xs font-medium text-destructive'>
          {reason}
        </p>
      )}
      <p className='text-xs font-medium text-muted-foreground'>
        消さなかった元ファイルは、そのまま残っています。スナップショットがある間は、空き容量は増えません
      </p>
      <div className='flex flex-wrap gap-2'>
        {remaining > 0 && (
          <Button type='button' size='lg' disabled={busy} onClick={onResume}>
            残り {remaining.toLocaleString()} 件を再開する
          </Button>
        )}
        <Button type='button' variant='outline' size='lg' onClick={onBack}>
          フォルダを選び直す
        </Button>
      </div>
      <KeptSourceList rows={kept} />
    </div>
  );
}
