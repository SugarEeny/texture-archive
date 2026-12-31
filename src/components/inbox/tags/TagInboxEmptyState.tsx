import { Link } from 'react-router-dom';
import { SearchX, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  /** 検索・絞り込みのせいで 0 件 */
  filtered: boolean;
  onClearFilters: () => void;
  /** 「出さない」の一覧を見ている */
  hidden: boolean;
  hiddenCount: number;
  onShowHidden: () => void;
}

/** タグの取り込みの空の状態（design_system §7.8: アイコン + 文言 + 次の一手） */
export function TagInboxEmptyState({
  filtered,
  onClearFilters,
  hidden,
  hiddenCount,
  onShowHidden
}: Props) {
  const Icon = filtered ? SearchX : Tag;
  return (
    <div className='flex flex-col items-center gap-2 rounded-xl border border-border px-6 py-10 text-center'>
      <Icon className='size-8 text-muted-foreground' aria-hidden />
      <p className='text-sm font-semibold'>
        {filtered
          ? '条件に合うタグはありません'
          : hidden
            ? '「出さない」にしたタグはありません'
            : '未登録のタグはありません'}
      </p>
      {!filtered && !hidden && (
        <p className='text-xs text-muted-foreground'>
          拡張から新しいタグを持つ採録が届くと、ここに並びます
        </p>
      )}
      <div className='mt-2 flex flex-wrap justify-center gap-2'>
        {filtered ? (
          <Button type='button' variant='outline' size='sm' onClick={onClearFilters}>
            絞り込みを外す
          </Button>
        ) : (
          <Button asChild variant='outline' size='sm'>
            <Link to='/inbox'>採録の一覧へ</Link>
          </Button>
        )}
        {!filtered && !hidden && hiddenCount > 0 && (
          <Button type='button' variant='ghost' size='sm' onClick={onShowHidden}>
            出さないにした {hiddenCount.toLocaleString()} 件を見る
          </Button>
        )}
      </div>
    </div>
  );
}
