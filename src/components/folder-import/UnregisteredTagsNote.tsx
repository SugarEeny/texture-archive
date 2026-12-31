import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { useTagInbox } from '@/hooks/inbox/tags/useTagInbox';

/** 採録に未登録のタグが残っているときの案内。補助の情報なので、数えられなければ何も出さない */
export function UnregisteredTagsNote() {
  const { items } = useTagInbox();
  const count = items.filter(({ hidden }) => !hidden).length;
  if (count === 0) return null;
  return (
    <div className='mb-6 flex items-start gap-3 rounded-xl border border-warning bg-card p-4'>
      <TriangleAlert size={16} aria-hidden className='mt-0.5 shrink-0 text-warning' />
      <div className='flex min-w-0 flex-col items-start gap-1'>
        <p className='text-sm font-semibold'>未登録のタグが {count.toLocaleString()} 件あります</p>
        <p className='text-xs font-medium text-muted-foreground'>
          先に決めておくと、取り込む作品にそのまま付きます。あとで決めて付けることもできます
        </p>
        <Link to='/inbox/tags' className='text-xs font-semibold text-primary underline'>
          タグの取り込みで決める
        </Link>
      </div>
    </div>
  );
}
