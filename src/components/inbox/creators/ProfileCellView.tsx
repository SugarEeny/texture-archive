import { cn } from '../../../lib/utils';
import type { ProfileField } from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import type { ProfileCell } from '../../../utils/creators/profileView';

interface Props {
  cell: ProfileCell;
  field: ProfileField;
  /** 画像の説明（届いた / マスタ） */
  alt: string;
  /** SP は画像をひと回り小さくする */
  compact?: boolean;
}

/** 比較表のセルの中身。画像（アイコンは丸・カバーは横長）/ 文字（複数行は 1 行ずつ省略）/ 値なし */
export function ProfileCellView({ cell, field, alt, compact = false }: Props) {
  if (cell.type === 'image') {
    const cover = field === 'cover';
    return (
      <img
        src={cell.url}
        alt={alt}
        className={cn(
          'border border-border bg-muted object-cover',
          cover ? 'rounded-sm' : 'rounded-full',
          compact ? (cover ? 'h-8 w-24' : 'size-8') : cover ? 'h-10 w-32' : 'size-10'
        )}
      />
    );
  }
  if (cell.type === 'empty') {
    return <span className='text-sm text-muted-foreground'>{cell.text}</span>;
  }
  return (
    <div className='min-w-0'>
      {cell.lines.map((line) => (
        <span key={line} className='block truncate text-sm'>
          {line}
        </span>
      ))}
    </div>
  );
}
