/** 区間の詳細調整モーダルのフッター。区間の長さ（PC のみ）・[キャンセル]・主ボタン [区間を反映] */
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

interface Props {
  /** 区間の長さの表示。null なら出さない（SP は見出し側に出す） */
  lengthLabel: string | null;
  onCancel: () => void;
  onApply: () => void;
  /** 左の空き（継ぎ目の試聴など） */
  leftSlot?: ReactNode;
}

export function LoopDetailFooter({ lengthLabel, onCancel, onApply, leftSlot }: Props) {
  return (
    // SP（下シート）ではスクロールしても押せるよう下端に固定し、シートの下余白（safe-area）も ::after の面で覆う（sticky は Body の外へ出られないため）。区間の長さは SP では見出し側に出す
    <div className='sticky bottom-0 flex items-center gap-3 border-t border-border bg-card pt-3 after:absolute after:inset-x-0 after:top-full after:h-[max(1rem,env(safe-area-inset-bottom))] after:bg-card md:static md:after:hidden'>
      <div className='flex min-w-0 flex-1 justify-start'>{leftSlot}</div>
      {lengthLabel && (
        <span className='text-sm text-muted-foreground tabular-nums'>{lengthLabel}</span>
      )}
      <Button variant='outline' className='rounded-lg' onClick={onCancel}>
        キャンセル
      </Button>
      <Button className='rounded-lg' onClick={onApply}>
        区間を反映
      </Button>
    </div>
  );
}
