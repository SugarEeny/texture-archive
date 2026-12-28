import { cn } from '@/lib/utils';

interface Props {
  /** false の間は高さ0へ畳む（アンマウント前のフェードアウト） */
  visible: boolean;
  title: string;
  onClick: () => void;
}

/**
 * いま見ている作品を、その入口（「すべての作品」/ カスタムビュー / マイリスト）の
 * 直下に L字ラインでぶら下げる子アイテム。
 *
 * グリッド行（`grid-rows-[1fr]` ⇄ `[0fr]`）で高さをアニメーションさせる。
 * 出し入れの状態機械は `useSubItemAnimation` が持ち、ここは見た目だけを担う。
 */
export function ContentSubNavItem({ visible, title, onClick }: Props) {
  return (
    <div
      className={cn(
        'grid transition-all duration-250 ease-in-out',
        visible ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
      )}
    >
      <div className='overflow-hidden'>
        <div className='pb-1.5'>
          <div
            data-testid='content-sub-nav'
            className='relative flex items-center px-3 py-1.5 cursor-pointer text-sm text-primary font-medium'
            onClick={onClick}
          >
            {/* L字ライン: 縦線 */}
            <div className='absolute left-5 top-0 h-1/2 w-px bg-primary/30' />
            {/* L字ライン: 横線 */}
            <div className='absolute left-5 top-1/2 w-3 h-px bg-primary/30' />
            <span className='ml-9 truncate'>{title}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
