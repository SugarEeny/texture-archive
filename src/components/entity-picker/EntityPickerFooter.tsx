import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { EntitySuggestionItem } from '@/services/api/types';

interface EntityPickerFooterProps {
  selected: readonly EntitySuggestionItem[];
  onRemove: (id: number) => void;
  onCommitAndClose: () => void;
  onCommitAndContinue: () => void;
  /** 呼び出し側の都合（送信中など）で操作を止める。選択0件でも自動的に無効化される */
  disabled?: boolean;
}

/**
 * 人物選択モーダルのフッター。選択済みをチップで見せ、確定操作を2つ出す。
 * 「追加して続ける」はモーダルを開いたまま選択だけクリアする用途（続けて別の役割で選ぶ）。
 * チップ自体が解除ボタンなので、Badge は asChild で <button> を借りる（span 内に button を
 * 入れ子にしない）。
 */
export function EntityPickerFooter({
  selected,
  onRemove,
  onCommitAndClose,
  onCommitAndContinue,
  disabled
}: EntityPickerFooterProps) {
  const isDisabled = disabled === true || selected.length === 0;

  return (
    <div className='flex flex-col gap-3'>
      {selected.length > 0 && (
        <div className='flex flex-wrap gap-1.5'>
          {selected.map((person) => (
            <Badge key={person.id} variant='secondary' asChild className='font-normal'>
              <button
                type='button'
                aria-label={`${person.name} を選択から外す`}
                onClick={() => onRemove(person.id)}
                className='cursor-pointer hover:bg-accent'
              >
                {person.name}
                <X size={12} className='text-muted-foreground' />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className='flex items-center justify-end gap-2'>
        <Button variant='outline' onClick={onCommitAndContinue} disabled={isDisabled}>
          追加して続ける
        </Button>
        <Button onClick={onCommitAndClose} disabled={isDisabled}>
          追加して閉じる
        </Button>
      </div>
    </div>
  );
}
