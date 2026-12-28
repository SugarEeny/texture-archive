import type { ReactNode } from 'react';
import { ContentAddCards } from '../common/ContentAddEntries';
import { EmptyShelfArt } from './EmptyShelfArt';

interface ContentsEmptyStateProps {
  /** 絞り込み・キーワード検索で 0 件になったとき。作品そのものが無いのと言い分ける */
  filtered?: boolean;
  /** 作品を追加する 3 つの入口を出す。追加できる相手（管理者）かはページ側が決める */
  addable?: boolean;
  /** 次の一手のボタン。押せる相手と場面をページ側が決めて渡す */
  action?: ReactNode;
}

/** 作品一覧の 0 件表示 */
export default function ContentsEmptyState({
  filtered = false,
  addable = false,
  action
}: ContentsEmptyStateProps) {
  const addLead = addable ? '種類を選んで追加してください' : '新しい作品を追加してください';
  return (
    <div className='flex flex-col items-center justify-center gap-3 py-24 text-center text-sm'>
      <EmptyShelfArt />
      <div>
        <p className='font-semibold'>
          {filtered ? '条件に一致する作品がありません' : '作品がありません'}
        </p>
        <p className='text-muted-foreground'>
          {filtered ? '絞り込みやキーワードを変えてみてください' : addLead}
        </p>
      </div>
      {addable && <ContentAddCards />}
      {action}
    </div>
  );
}
