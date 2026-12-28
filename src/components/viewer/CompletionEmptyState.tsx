import { Check } from 'lucide-react';
import { Button } from '../ui/button';

interface Props {
  onClose: () => void;
  onDismiss: () => void;
}

/** 読了リストが空のときの空状態（docs/design_system.md §7.8） */
export function CompletionEmptyState({ onClose, onDismiss }: Props) {
  return (
    <div className='flex flex-col items-center gap-3 py-12 text-center'>
      <Check size={28} strokeWidth={1.5} className='text-muted-foreground' aria-hidden />
      <h2 className='text-lg font-semibold text-foreground'>おつかれさまでした！</h2>
      <p className='text-sm text-muted-foreground'>同じシリーズや作者の作品はまだありません。</p>
      <div className='mt-2 flex gap-2'>
        <Button onClick={onDismiss}>閉じる</Button>
        <Button variant='outline' onClick={onClose}>
          前のページに戻る
        </Button>
      </div>
    </div>
  );
}
