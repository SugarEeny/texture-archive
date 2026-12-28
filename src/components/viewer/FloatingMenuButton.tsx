import type { ReactNode } from 'react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import { FLOATING_ICON } from './floatingMenuStyles';

interface Props {
  icon: ReactNode;
  label: string;
  /** 未指定時は label と同じ値が使われる */
  title?: string;
  /** true にするとラベルテキストを非表示にする（SP/PC 両方でアイコンのみ） */
  iconOnly?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * フローティングメニューのモーダル起動ボタン。
 * PC (lg+: ≥1024px) はアイコン + テキスト、SP はアイコンのみ表示する。
 * iconOnly=true の場合は PC でもアイコンのみ（label は title のみに使用）。
 */
export function FloatingMenuButton({ icon, label, title, iconOnly, onClick, className }: Props) {
  return (
    <Button
      variant='ghost'
      size='icon'
      title={title ?? label}
      className={cn(!iconOnly && 'lg:w-auto lg:px-3', FLOATING_ICON, className)}
      onClick={onClick}
    >
      {icon}
      {!iconOnly && <span className='hidden lg:inline'>{label}</span>}
    </Button>
  );
}
