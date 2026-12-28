import type { ReactNode } from 'react';
import { Tag } from '../common/Tag';

interface Props {
  title: string;
  /** 件数バッジ。null なら出さない */
  count: number | null;
  /** 右側（履歴の結果チップなど） */
  right?: ReactNode;
}

/** セクション見出し: eyebrow（docs/design_system.md §2.1）+ 件数バッジ + 右側の操作 */
export function TaskSectionHeading({ title, count, right }: Props) {
  return (
    <div className='mb-2 flex items-center gap-2'>
      <h2 className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        {title}
      </h2>
      {count !== null && <Tag>{count.toLocaleString('ja-JP')}</Tag>}
      {right && <div className='ml-auto min-w-0'>{right}</div>}
    </div>
  );
}
