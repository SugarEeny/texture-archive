import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';

interface Props {
  /** 帯の一文（`describeConfirmBand`）。空なら帯ごと出さない */
  text: string;
  /** マスタのクリエイターを選んでいる */
  canConfirm: boolean;
  isConfirming: boolean;
  onConfirm: () => void;
  /** inline = PC（詳細の下のカード）/ fixed = SP（スクロール領域の下端に固定。sticky） */
  variant?: 'inline' | 'fixed';
}

/**
 * プロフィールタブの確定の帯。「確定すると、…を「名前」へ反映します。」の一文と主ボタン「この対応で確定」。
 * 対応が無い（クリエイター未選択）ときはボタンを押せず、一文（押せない理由）を警告の色で出す。`PlanConfirmBar` と同じ variant。
 */
export const ProfileConfirmBar = memo(function ProfileConfirmBar({
  text,
  canConfirm,
  isConfirming,
  onConfirm,
  variant = 'inline'
}: Props) {
  if (text === '') return null;
  const fixed = variant === 'fixed';
  return (
    <div
      data-testid='profile-confirm-bar'
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4',
        fixed &&
          'sticky bottom-0 rounded-none border-x-0 border-b-0 bg-background pb-[max(1rem,env(safe-area-inset-bottom))]'
      )}
    >
      <p
        className={cn(
          'min-w-60 flex-1 text-xs',
          canConfirm ? 'text-muted-foreground' : 'text-warning'
        )}
      >
        {text}
      </p>
      <Button
        type='button'
        disabled={!canConfirm || isConfirming}
        onClick={onConfirm}
        className={cn(fixed && 'w-full')}
      >
        {isConfirming ? '確定中…' : 'この対応で確定'}
      </Button>
    </div>
  );
});
