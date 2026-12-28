import { Button } from '@/components/ui/button';
import { Tag } from '@/components/common/Tag';
import { cn } from '@/lib/utils';
import { DuplicateBriefSummary } from './DuplicateBriefSummary';
import type { DuplicateContentBrief } from '@/types/duplicates';

interface Props {
  brief: DuplicateContentBrief;
  /** この作品を残す側にしているか */
  kept: boolean;
  disabled: boolean;
  onSelectKeep: (id: number) => void;
}

/**
 * 比較モーダルの片側。どちらを残すかはここで選ぶ。
 * 既定は合計ファイルサイズが大きい方（→ `pickKeepBrief`）だが、人が上書きできる。
 */
export function DuplicateSideCard({ brief, kept, disabled, onSelectKeep }: Props) {
  return (
    <div
      className={cn(
        'flex h-full flex-col gap-3 rounded-lg border p-3',
        // border は muted のまま（硬い border-primary を避ける規約）。選択は塗りとバッジで示す
        kept ? 'border-border bg-primary-soft' : 'border-border bg-muted'
      )}
    >
      <div className='flex items-center justify-between gap-2'>
        {kept ? (
          <Tag variant='accent'>残す側</Tag>
        ) : (
          <>
            <Tag>消える側</Tag>
            <Button
              type='button'
              size='sm'
              variant='ghost'
              disabled={disabled}
              aria-label={`${brief.title} を残す`}
              onClick={() => onSelectKeep(brief.id)}
            >
              こちらを残す
            </Button>
          </>
        )}
      </div>
      <DuplicateBriefSummary brief={brief} size='sm' />
    </div>
  );
}
