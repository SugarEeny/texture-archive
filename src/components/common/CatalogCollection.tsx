import { forwardRef, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { VirtuosoGrid, type ListRange, type VirtuosoGridHandle } from 'react-virtuoso';
import { ScrollTopButton } from './ScrollTopButton';
import { usePeopleListNarrowMode } from '../../hooks/usePeopleListNarrowMode';
import { usePeopleListScrollState } from '../../hooks/usePeopleListScrollState';
import type { PeopleViewMode } from '@/utils/peopleViewStore';
import { BrandSpinner } from '@/components/common/BrandSpinner';

export type CatalogItemMode = 'card' | 'list';

interface Props {
  /** 項目数（0 で空状態、isLoading 中はスピナー） */
  itemCount: number;
  viewMode: PeopleViewMode;
  isLoading: boolean;
  search: string;
  /** 1 項目の描画。mode は幅フォールバック後の実効表示形式 */
  renderItem: (index: number, mode: CatalogItemMode) => React.ReactNode;
  /**
   * カード表示のグリッド class（列の最小幅を決める）。**参照が変わるとグリッドが作り直される**ので定数を渡す。
   * 例: `grid grid-cols-[repeat(auto-fill,minmax(min(432px,100%),1fr))] gap-4`
   */
  cardGridClassName: string;
  /** 下余白スペーサーの data-testid */
  bottomSpacerTestId?: string;
  /**
   * スクロール位置を sessionStorage に覚えるためのキー（例 'people:creator'）。
   * 絞り込み中 / ソート中は undefined を渡して保存も復元も止める（→ usePeopleListScrollState）
   */
  storageKey?: string;
}

// 行表示: 1列グリッド＋行間の仕切り線（divide-y は通常の兄弟要素セレクタのため
// VirtuosoGrid が並べる通常子要素に対してもそのまま機能する）
const RowList = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
  <div ref={ref} {...props} className='grid grid-cols-1 divide-y divide-border' />
));
RowList.displayName = 'CatalogRowList';

const GridItem = (props: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />;

/**
 * VirtuosoGrid の List / Footer をカード用 class・スペーサー id ごとに 1 度だけ作る。
 * VirtuosoGrid の List/Item はコンポーネント外（またはメモ化）で参照を安定させる（ContentList.tsx 参照）
 */
function buildCardComponents(cardGridClassName: string, spacerTestId: string) {
  const CardList = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    (props, ref) => <div ref={ref} {...props} className={cardGridClassName} />
  );
  CardList.displayName = 'CatalogCardList';
  // 一番下までスクロールしたときの下余白。List へ padding を付けると Virtuoso が仮想化のために
  // 書き込む inline style（paddingTop/paddingBottom）と衝突するため、Footer として末尾に置く。
  // スクロール親（AppLayout）は左右の safe-area しか持たないため、ここで下側を足す
  const Footer = () => (
    <div data-testid={spacerTestId} className='h-[calc(1.25rem+env(safe-area-inset-bottom))]' />
  );
  return { CardList, Footer };
}

/**
 * クリエイター / パブリッシャー / シリーズ / タグ一覧の表示器（殻）。VirtuosoGrid で仮想スクロールする
 * （ContentList.tsx と同様の方針。customScrollParent は使わず、このコンポーネント自身の
 * overflow-y-auto の中で Virtuoso 自身がスクロールを持つ。ViewerThumbnailGrid.tsx が前例）。
 *
 * 表示形式（カード/リスト）は次の1つの effectiveMode に集約する: viewMode='card' なら常に
 * カード、viewMode='list' でもコンテナ幅640px未満（usePeopleListNarrowMode）はカードへ
 * フォールバックする。以前は両方を常時DOM描画しCSSの @container で出し分けていたが、
 * Virtuosoインスタンスが二重に走ってしまうため、JS側でどちらか一方だけをマウントする方式に
 * 変更した。
 *
 * 項目の中身（カード / 行）は renderItem が決める。ここは ready 判定・スクロール復元・先頭へ戻るだけを持つ。
 */
export function CatalogCollection({
  itemCount,
  viewMode,
  isLoading,
  search,
  renderItem,
  cardGridClassName,
  bottomSpacerTestId = 'catalog-list-bottom-spacer',
  storageKey
}: Props) {
  const { containerRef, isNarrow } = usePeopleListNarrowMode();
  const effectiveMode: CatalogItemMode = viewMode === 'card' || isNarrow ? 'card' : 'list';

  // VirtuosoGrid の初期計測が完了するまで false（スピナーを表示。ContentList.tsx と同じ方針）。
  // readyStateChanged が発火したタイミングで true にしてグリッドを表示する。
  // 実機確認で、これが無いと初回マウント直後に1件だけ描画された不完全な状態が一瞬見えることを確認した。
  // リセット条件（0件になった/List・Itemが差し替わる effectiveMode 変化）は1つの key にまとめ、
  // 「render 中に前回値と比較して調整する」パターン（CardThumbnail.tsx 等と同型）で判定する。
  // useEffect 内で setState すると、子（VirtuosoGrid）の readyStateChanged(true) と実行順が
  // 競合し初回マウント直後に true→false と巻き戻ってしまうため、render フェーズでの同期判定にした
  const resetKey = itemCount === 0 ? 'empty' : effectiveMode;
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  const [isGridReady, setIsGridReady] = useState(false);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setIsGridReady(false);
  }

  const cardParts = useMemo(
    () => buildCardComponents(cardGridClassName, bottomSpacerTestId),
    [cardGridClassName, bottomSpacerTestId]
  );
  const components = useMemo(
    () => ({
      List: effectiveMode === 'card' ? cardParts.CardList : RowList,
      Item: GridItem,
      Footer: cardParts.Footer
    }),
    [effectiveMode, cardParts]
  );

  const scrollState = usePeopleListScrollState(storageKey, effectiveMode);
  const virtuosoRef = useRef<VirtuosoGridHandle>(null);
  const scrollToTop = useCallback(() => virtuosoRef.current?.scrollToIndex(0), []);

  // 位置復元は Virtuoso 内部のスクロール要素へ直接書き込む（理由は usePeopleListScrollState を参照）
  const scrollerElRef = useRef<HTMLElement | null>(null);
  const attachScroller = useCallback((el: HTMLElement | null) => {
    scrollerElRef.current = el;
  }, []);

  // 復元の適用は readyStateChanged の中ではなく、isGridReady が反映された後に行う。
  // readyStateChanged の時点ではグリッドがまだ visibility:hidden の中にあり、iOS WebKit は
  // 非可視・生成直後の要素への scrollTop 書き込みを（特にスワイプバック遷移中に）落とすため、
  // 一覧が先頭に戻ってしまう。可視化がコミットされた後に書く必要がある
  const { applyRestoredScrollTop } = scrollState;
  useLayoutEffect(() => {
    if (!isGridReady) return;
    applyRestoredScrollTop(scrollerElRef.current);
  }, [isGridReady, applyRestoredScrollTop]);

  // 「先頭に戻る」ボタンの表示判定は Virtuoso の rangeChanged（描画中の範囲）で行う。
  // atTopStateChange（scrollTop が 0 かどうか）だと 1px スクロールしただけで出てしまうため、
  // 「先頭の項目が画面から外れたら出す」を閾値代わりにする。判定元が Virtuoso 自身の状態なので、
  // ホイール操作でもボタンによる scrollToIndex でも同じ経路で追随する
  const [isScrolledDown, setIsScrolledDown] = useState(false);
  const { onRangeChanged } = scrollState;
  const handleRangeChanged = useCallback(
    (range: ListRange) => {
      onRangeChanged(range);
      setIsScrolledDown(range.startIndex > 0);
    },
    [onRangeChanged]
  );

  const itemContent = useCallback(
    (index: number) => renderItem(index, effectiveMode),
    [renderItem, effectiveMode]
  );

  return (
    <div ref={containerRef} className='relative flex-1 min-h-0 overflow-y-auto'>
      {isLoading ? (
        <div className='flex items-center justify-center py-16'>
          <BrandSpinner size={20} data-testid='loading-spinner' className='text-muted-foreground' />
        </div>
      ) : itemCount === 0 ? (
        <div className='py-16 text-center text-sm text-muted-foreground/50'>
          {search ? `「${search}」に一致するデータがありません` : 'データがありません'}
        </div>
      ) : (
        <>
          {!isGridReady && (
            <div className='absolute inset-0 flex items-center justify-center'>
              <BrandSpinner
                size={20}
                data-testid='loading-spinner'
                className='text-muted-foreground'
              />
            </div>
          )}
          <div style={{ height: '100%', visibility: isGridReady ? 'visible' : 'hidden' }}>
            {/* key で表示形式ごとに作り直す。initialTopMostItemIndex（切替前に見えていた位置）は
                初期化時のみ参照されるため、作り直さないとアンカーが効かない */}
            <VirtuosoGrid
              key={effectiveMode}
              ref={virtuosoRef}
              style={{ height: '100%' }}
              totalCount={itemCount}
              components={components}
              itemContent={itemContent}
              restoreStateFrom={scrollState.restoreStateFrom}
              initialTopMostItemIndex={scrollState.initialTopMostItemIndex}
              stateChanged={scrollState.onStateChanged}
              rangeChanged={handleRangeChanged}
              scrollerRef={attachScroller}
              readyStateChanged={(ready) => {
                if (!ready) return;
                setIsGridReady(true);
              }}
            />
          </div>
          <ScrollTopButton visible={isGridReady && isScrolledDown} onClick={scrollToTop} />
        </>
      )}
    </div>
  );
}
