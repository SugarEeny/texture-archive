import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

/** 気付いてほしい注意。警告の色は枠と文字に置く（面は塗らない） */
export function WarningNote({ children }: { children: ReactNode }) {
  return (
    <p className='flex items-start gap-2 rounded-lg border border-warning px-3 py-2 text-xs font-medium text-warning'>
      <TriangleAlert size={16} aria-hidden className='shrink-0' />
      {/* 文の途中にタグが入っても、1 つの文として折り返す */}
      <span className='min-w-0'>{children}</span>
    </p>
  );
}
