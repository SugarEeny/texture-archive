import { Undo2, X } from 'lucide-react';
import { Button } from '../ui/button';

interface Props {
  /** 前のページに戻る */
  onClose: () => void;
  /** 閉じる（来た画面へ戻る） */
  onDismiss: () => void;
}

/** 読了画面の操作列。SP は 2 等分の全幅、PC は横並び */
export function CompletionActions({ onClose, onDismiss }: Props) {
  return (
    <div className='grid grid-cols-2 gap-2 @xl:flex @xl:shrink-0'>
      <Button variant='outline' className='h-10 @xl:h-9' onClick={onClose}>
        <Undo2 aria-hidden />
        前のページに戻る
      </Button>
      <Button variant='outline' className='h-10 @xl:h-9' onClick={onDismiss}>
        <X aria-hidden />
        閉じる
      </Button>
    </div>
  );
}
