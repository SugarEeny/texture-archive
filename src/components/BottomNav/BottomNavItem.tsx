import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  /** マイリスト未取得でお気に入りの遷移先が決まらない間など */
  disabled?: boolean;
  onClick: () => void;
}

/**
 * ボトムタブバーの 1 タブ。アイコン + ラベルの 2 行。
 *
 * 無効時も **DOM から外さず** `aria-disabled` で表現する（タブが減ると残りの
 * 幅が広がって押し場所がずれるため）。色はサイドバーの行と揃える。
 */
export function BottomNavItem({ icon: Icon, label, active, disabled, onClick }: Props) {
  return (
    <button
      type='button'
      aria-current={active ? 'page' : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(
        'flex h-full flex-col items-center justify-center gap-0.5 transition-colors',
        active ? 'text-primary' : 'text-muted-foreground',
        disabled ? 'opacity-50' : 'active:bg-accent'
      )}
    >
      <Icon size={20} strokeWidth={1.5} className='shrink-0' />
      <span className={cn('text-[11px] leading-none font-medium', active && 'font-bold')}>
        {label}
      </span>
    </button>
  );
}
