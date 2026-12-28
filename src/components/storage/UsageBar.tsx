import { toPercent } from '../../utils/storageUsage';

export interface UsageSegment {
  id: string;
  bytes: number;
  colorClass: string;
}

interface UsageBarProps {
  segments: UsageSegment[];
  total: number;
  className?: string;
}

/** 用途別・種類別で共用する積み上げバー */
export function UsageBar({ segments, total, className }: UsageBarProps) {
  const visible = segments.filter((segment) => segment.bytes > 0);

  return (
    <div
      className={`flex h-2.5 w-full overflow-hidden rounded-full bg-muted ${className ?? ''}`}
      role='presentation'
    >
      {visible.map((segment) => (
        <div
          key={segment.id}
          className={segment.colorClass}
          style={{ width: `${toPercent(segment.bytes, total)}%` }}
        />
      ))}
    </div>
  );
}
