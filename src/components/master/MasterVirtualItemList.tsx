import { forwardRef, useState } from 'react';
import { VirtuosoGrid } from 'react-virtuoso';
import { cn } from '@/lib/utils';
import { MasterItemList } from './MasterItemList';

interface Props<T> {
  items: readonly T[];
  keyOf: (item: T) => React.Key;
  /** 1 行（`MasterItem`）。**全部の行を同じ高さにする**（1 行目の高さから全体の高さを求めるため） */
  renderItem: (item: T) => React.ReactNode;
  isLoading: boolean;
  search: string;
  hasActiveFilters?: boolean;
}

// VirtuosoGrid は List の gap を読んで配置を決める。参照が変わると作り直されるので外に置く。
// 左右と上下の 4px は、行のフォーカス outline がスクロール容器で切れないための余白（MasterItemList と同じ）
const List = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
  <div ref={ref} {...props} className='grid grid-cols-1 gap-3 px-1 sm:grid-cols-2' />
));
List.displayName = 'MasterVirtualList';
const Item = (props: React.HTMLAttributes<HTMLDivElement>) => (
  <div {...props} className='min-w-0' />
);
const Spacer = () => <div className='h-1' />;
const COMPONENTS = { List, Item, Header: Spacer, Footer: Spacer };

function VirtualGrid<T>({
  items,
  keyOf,
  renderItem
}: Pick<Props<T>, 'items' | 'keyOf' | 'renderItem'>) {
  // 大きさを測り終えるまでは 1 行だけが描かれるので隠す
  const [ready, setReady] = useState(false);
  return (
    <div className={cn('-m-1 min-h-0 flex-1', !ready && 'invisible')}>
      <VirtuosoGrid
        style={{ height: '100%' }}
        totalCount={items.length}
        components={COMPONENTS}
        computeItemKey={(index) => keyOf(items[index])}
        itemContent={(index) => renderItem(items[index])}
        increaseViewportBy={400}
        readyStateChanged={(isReady) => isReady && setReady(true)}
      />
    </div>
  );
}

/**
 * 件数の多いマスタ（タグ）の一覧。見えている行だけを描く。`MasterItemList` は全部の行を描くので、
 * 3,500 件では検索欄に 1 文字入れるたびに 0.2〜0.5 秒かかる。見た目と空のときの文言は同じ。
 * 読み直しの間も一覧を残す（消すと、保存するたびにスクロール位置が先頭へ戻る）。
 */
export function MasterVirtualItemList<T>({
  items,
  keyOf,
  renderItem,
  isLoading,
  ...empty
}: Props<T>) {
  if (items.length > 0) return <VirtualGrid items={items} keyOf={keyOf} renderItem={renderItem} />;
  return (
    <MasterItemList isLoading={isLoading} isEmpty {...empty}>
      {null}
    </MasterItemList>
  );
}
