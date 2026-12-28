import type { ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '@/lib/utils';

interface Props {
  id: number;
  /** true なら掴めない（他人の行）。dnd-kit の属性も付けない */
  disabled: boolean;
  children: ReactNode;
}

/** サイドバーの行を SidebarSortable の中で掴めるようにする薄い包み。行全体がつまみ。 */
export function SortableNavRow({ id, disabled, children }: Props) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id,
    disabled
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('relative', isDragging && 'z-10 opacity-60')}
      {...(disabled ? {} : { ...attributes, role: undefined, tabIndex: undefined })}
      {...(disabled ? {} : listeners)}
    >
      {children}
    </div>
  );
}
