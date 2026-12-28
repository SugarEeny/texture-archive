/**
 * 責務: SwipeActionRow の右端に出す操作ボタン列（アイコンのみ 44px / 個）。
 * 利用元: SwipeActionRow
 * 依存: lucide-react（アイコン型）
 * 注意: 幅（style.width）は useRowSwipe が DOM へ直接書く。style prop に width を書かない
 *       （再レンダーで上書きして追従が飛ぶ）。閉じている間は inert でフォーカス・読み上げから外す。
 */
import type { LucideIcon } from 'lucide-react';
import type { MouseEvent, Ref } from 'react';
import { cn } from '@/lib/utils';

export interface SwipeAction {
  key: string;
  icon: LucideIcon;
  /** aria-label / title に使う */
  label: string;
  tone?: 'default' | 'destructive';
  onSelect: () => void;
}

interface SwipeActionStripProps {
  actions: SwipeAction[];
  isOpen: boolean;
  /** 押下で実行した後に列を閉じる */
  onDone: () => void;
  stripRef: Ref<HTMLDivElement>;
  className?: string;
}

const TONE_CLASS = {
  default: 'bg-secondary text-secondary-foreground',
  destructive: 'bg-destructive text-white'
} as const;

export function SwipeActionStrip({
  actions,
  isOpen,
  onDone,
  stripRef,
  className
}: SwipeActionStripProps) {
  const handleSelect = (e: MouseEvent, action: SwipeAction) => {
    e.stopPropagation();
    action.onSelect();
    onDone();
  };
  return (
    <div
      ref={stripRef}
      inert={!isOpen}
      className={cn('flex shrink-0 self-stretch overflow-hidden', className)}
    >
      {actions.map((action) => (
        <button
          key={action.key}
          type='button'
          aria-label={action.label}
          title={action.label}
          onClick={(e) => handleSelect(e, action)}
          className={cn(
            'flex w-11 shrink-0 items-center justify-center',
            TONE_CLASS[action.tone ?? 'default']
          )}
        >
          <action.icon className='h-4 w-4' />
        </button>
      ))}
    </div>
  );
}
