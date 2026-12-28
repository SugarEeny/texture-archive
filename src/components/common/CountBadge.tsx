import { cn } from '../../lib/utils';

interface Props {
  count: number;
  /** 現在地の行に置くとき true（地が bg-primary-soft なので、バッジの地を bg-card にして浮かせる） */
  active?: boolean;
}

/**
 * 行の右に添える件数の丸バッジ。0 のときは何も描かない。
 * 取り込みの種類の切り替え・サイドバー・パンくずのメニューで同じ見た目にそろえる
 */
export function CountBadge({ count, active = false }: Props) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground',
        active ? 'bg-card' : 'bg-muted'
      )}
    >
      {count}
    </span>
  );
}
