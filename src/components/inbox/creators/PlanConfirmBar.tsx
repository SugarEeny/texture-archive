import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { MISSING_CREATOR_HINT } from '../../../utils/creators/profileView';

interface Props {
  creatorName: string;
  /** 消えていなくて、まだ結ばれていないプランの数（ボタンの N） */
  unregisteredCount: number;
  /** 消えていて、結ばれていないプランの数（確定で廃止済みとして登録される） */
  goneUnboundCount: number;
  /** 選んだ人が覚えた対応と違う（確定すると対応を覚え直す） */
  changed: boolean;
  /** クリエイターを選んでいる */
  canConfirm: boolean;
  isConfirming: boolean;
  onConfirm: () => void;
  /** inline = PC（詳細の下のカード） / fixed = SP（スクロール領域の下端に固定。sticky） */
  variant?: 'inline' | 'fixed';
}

/**
 * 確定の帯。出すのは、未登録（N）か、消えた未登録（M）があるか、対応を変えたとき。
 * ボタンは N>0 なら「N 件をマスタに登録」、N=0 なら「この対応で反映」。
 * 補足は M>0 のとき「サイトから消えた M 件も廃止済みで登録される」。
 * クリエイター未選択（押せない）のときは、登録の説明の代わりに押せない理由を出す。
 */
export const PlanConfirmBar = memo(function PlanConfirmBar({
  creatorName,
  unregisteredCount: n,
  goneUnboundCount: m,
  changed,
  canConfirm,
  isConfirming,
  onConfirm,
  variant = 'inline'
}: Props) {
  if (n === 0 && m === 0 && !changed) return null;
  const fixed = variant === 'fixed';
  const lead =
    n > 0
      ? `確定すると、${fixed ? '' : `「${creatorName}」に`}届いたプラン ${n} 件がまとめてマスタに登録される。${fixed ? '' : '以後に届くプランも自動で反映される。'}`
      : `確定すると、${fixed ? '' : `「${creatorName}」の`}この対応で届いたプランを反映し直す。`;

  return (
    <div
      data-testid='plan-confirm-bar'
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4',
        fixed &&
          'sticky bottom-0 rounded-none border-x-0 border-b-0 bg-background pb-[max(1rem,env(safe-area-inset-bottom))]'
      )}
    >
      <div className='min-w-60 flex-1 text-xs text-muted-foreground'>
        {canConfirm ? <p>{lead}</p> : <p className='text-warning'>{MISSING_CREATOR_HINT}</p>}
        {m > 0 && <p>サイトから消えた {m} 件も廃止済みで登録される</p>}
      </div>
      <Button
        type='button'
        disabled={!canConfirm || isConfirming}
        onClick={onConfirm}
        className={cn(fixed && 'w-full')}
      >
        {isConfirming ? '登録中…' : n > 0 ? `${n} 件をマスタに登録` : 'この対応で反映'}
      </Button>
    </div>
  );
});
