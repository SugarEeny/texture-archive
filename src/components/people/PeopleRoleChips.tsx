import { cn } from '@/lib/utils';

export interface PeopleDetailRoleCount {
  roleId: string;
  roleName: string;
  count: number;
}

interface PeopleRoleChipsProps {
  roleCounts: PeopleDetailRoleCount[];
  /** 「すべて」チップに出す件数 */
  totalCount: number;
  activeRole: string | null;
  onRoleChange: (role: string | null) => void;
  className?: string;
}

function RoleChip({
  label,
  count,
  active,
  onClick
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={cn(
        'rounded-full px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'bg-primary-soft text-primary'
          : 'bg-muted text-muted-foreground hover:bg-accent'
      )}
    >
      {label} {count}
    </button>
  );
}

/** 役割で作品を絞り込むチップ列（「すべて N」+ 役割ごと）。roleCounts が空なら何も描かない */
export function PeopleRoleChips({
  roleCounts,
  totalCount,
  activeRole,
  onRoleChange,
  className
}: PeopleRoleChipsProps) {
  if (roleCounts.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      <RoleChip
        label='すべて'
        count={totalCount}
        active={activeRole === null}
        onClick={() => onRoleChange(null)}
      />
      {roleCounts.map((r) => (
        <RoleChip
          key={r.roleId}
          label={r.roleName}
          count={r.count}
          active={activeRole === r.roleId}
          onClick={() => onRoleChange(r.roleId)}
        />
      ))}
    </div>
  );
}
