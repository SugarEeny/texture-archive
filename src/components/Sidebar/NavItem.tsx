import React from 'react';
import { cn } from '@/lib/utils';
import { CountBadge } from '../common/CountBadge';

interface NavItemProps {
  icon?: React.ReactNode;
  label: string;
  active?: boolean;
  /** 行の右端に添える件数（0・未指定なら出さない） */
  badge?: number;
  onClick: () => void;
}

export const NavItem: React.FC<NavItemProps> = ({ icon, label, active, badge, onClick }) => (
  <div
    onClick={onClick}
    className={cn(
      // my-0.5: ホバー時のハイライトが隣の行とくっついて 1 枚の帯に見えないよう間を空ける
      'flex items-center gap-3 mx-2 my-0.5 px-3 py-2 rounded-xl cursor-pointer text-sm transition-colors',
      active
        ? 'bg-primary-soft text-primary font-medium'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
    )}
  >
    {icon && <span className='shrink-0 flex items-center justify-center'>{icon}</span>}
    <span className='truncate'>{label}</span>
    {badge !== undefined && (
      <span className='ml-auto shrink-0'>
        <CountBadge count={badge} active={active} />
      </span>
    )}
  </div>
);
