import { Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  /** 採録の題名（collectedTitleOf） */
  title: string;
  /** 取り込み済み（保存後に紐付ける）か */
  applied?: boolean;
  onImport: () => void;
  onDismiss: () => void;
}

/**
 * フォーム上部の帯。採録を候補にしていること（取り込み後は保存後に紐付けること）を告げる。
 * 帯は面を敷いてよい場所（design_system 6.3）で、沈んだ面は bg-muted の 1 値（6.4）
 */
export function CollectedImportBanner({ title, applied = false, onImport, onDismiss }: Props) {
  return (
    <div
      role='status'
      className='flex flex-wrap items-center gap-2 rounded-xl bg-muted px-4 py-2.5 text-sm'
    >
      <Inbox className='size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
      {/* 文言に最低幅を持たせ、足りなければボタンを次の行へ送る（基準 0 だと長い題名で細い縦長になる） */}
      <span className='min-w-0 flex-[1_1_15rem] break-all'>
        {applied
          ? `採録「${title}」を取り込みました。保存後に紐付けます`
          : `採録「${title}」を候補にしています`}
      </span>
      <div className='ml-auto flex shrink-0 gap-2'>
        <Button type='button' size='sm' variant='outline' onClick={onImport}>
          {applied ? 'もう一度取り込む' : '取り込む'}
        </Button>
        <Button type='button' size='sm' variant='ghost' onClick={onDismiss}>
          解除
        </Button>
      </div>
    </div>
  );
}
