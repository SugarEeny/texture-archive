import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { UnifiedModal } from '../UnifiedModal';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 「リセット」。即反映なので閉じない */
  onReset: () => void;
  /** 主ボタンの文言（「N 件を表示」等）。押すと閉じるだけ */
  showLabel: string;
  /** 開いたときのフォーカス先を差し替える（既定の動作を止めるなら preventDefault） */
  onOpenAutoFocus?: (event: Event) => void;
  children: ReactNode;
}

// PC(lg 以上) = 右端に全高で密着 / SP = 下端に密着のボトムシート。UnifiedModal のビューポートは
// 中央寄せ + 1rem の余白を持つので、Content 自体を fixed にしてその余白と中央寄せを抜ける
const PANEL_CLASS = cn(
  'fixed flex flex-col gap-5 overflow-y-auto border-border',
  'lg:inset-y-0 lg:right-0 lg:left-auto lg:h-[var(--app-height)] lg:w-90 lg:rounded-none lg:border-y-0 lg:border-r-0 lg:px-5 lg:pt-6 lg:pb-5',
  'max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[85dvh] max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:px-4 max-lg:pt-5 max-lg:pb-[max(1rem,env(safe-area-inset-bottom))]'
);

/** ドロワー内の節の見出し */
export function FilterEyebrow({ children }: { children: ReactNode }) {
  return <p className='mb-2 text-xs font-medium text-muted-foreground'>{children}</p>;
}

/**
 * 取り込み系一覧（採録・決済・プラン）の絞り込みドロワーの外枠。PC は右ドロワー、SP はボトムシート
 * （切り替えは CSS の lg）。タイトル行・children（各節）・フッター（リセット / 主ボタン）を縦に積む
 */
export function InboxFilterDrawerShell({
  open,
  onOpenChange,
  onReset,
  showLabel,
  onOpenAutoFocus,
  children
}: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      blurBackground={false}
      animation='fade'
      className={PANEL_CLASS}
      onOpenAutoFocus={onOpenAutoFocus}
    >
      <div className='flex items-center justify-between'>
        <DialogTitle>絞り込み</DialogTitle>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='閉じる'
          onClick={() => onOpenChange(false)}
        >
          <X className='size-4' />
        </Button>
      </div>
      {children}
      <div className='mt-auto flex gap-2'>
        <Button type='button' variant='outline' className='flex-1' onClick={onReset}>
          リセット
        </Button>
        <Button type='button' className='flex-1' onClick={() => onOpenChange(false)}>
          {showLabel}
        </Button>
      </div>
    </UnifiedModal>
  );
}
