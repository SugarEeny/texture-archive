import {
  useCallback,
  useMemo,
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { VirtuosoGrid, type ListRange } from 'react-virtuoso';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Content } from '../../types/ui';
import { useMasterData } from '../../contexts/useMasterData';
import ContentCard from './ContentCard';
import ContentRow from './ContentRow';
import ContentRowCompact from './ContentRowCompact';
import ContentTile from './ContentTile';
import ContentGalleryCell from './ContentGalleryCell';
import GalleryGridList from './GalleryGridList';
import ContentListSkeleton from './ContentListSkeleton';
import ContentsEmptyState from './ContentsEmptyState';
import { useContentsViewVars } from '../../hooks/useContentsViewVars';
import { useContentsViewValue } from '../../hooks/useContentsViewValue';
import { useContentsListScope } from '../../hooks/useContentsListScope';
import { useContentListScrollState } from '../../hooks/useContentListScrollState';
import { getContentsListAnchorIndex, setContentsListAnchor } from '../../utils/contentsListAnchor';
import type { UseContentSelectionReturn } from '../../hooks/useContentSelection';
import type { ContentsViewSettings } from '../../types/contentsView';

// DOM 構造が変わる値だけを個別に購読する（列数・余白・角丸等の見た目だけの値は
// useContentsViewVars が callback ref 経由で直接 DOM へ書き込むため、ここでは購読しない。
// セレクタをモジュールレベル定数にするのは、インライン関数だと毎レンダー新しい参照になり
// useSyncExternalStore 側で不要な再購読が起きるため）
const selectViewMode = (v: ContentsViewSettings) => v.viewMode;
const selectTileShowTitle = (v: ContentsViewSettings) => v.tile.showTitle;
const selectTileShowBadge = (v: ContentsViewSettings) => v.tile.showBadge;

interface ContentListProps {
  products: Content[];
  isLoading?: boolean;
  hasMore?: boolean;
  loadMore?: () => void;
  selection: UseContentSelectionReturn;
  onDelete?: (id: number, title: string) => void;
  /** ゴミ箱のみ。カードメニューからの単一復元 */
  onRestore?: (id: number) => void;
  /** ゴミ箱のみ。カードメニューからの単一完全削除（確認ダイアログはページ側） */
  onPermanentDelete?: (id: number, title: string) => void;
  onShowVariants?: (product: Content) => void;
  onDownload?: (product: Content) => void;
  storageKey?: string;
  /** 表示形式（viewMode）切替をまたいで「見ていた作品」の位置を保つためのキー。検索条件ごとに一意 */
  cacheKey?: string;
  /**
   * POP 復元（sessionStorage の grid-state）を使ってよいか。既定 true。
   * ContentsPage は「このページに来た最初の一度」だけ true を渡し、viewMode 切替による
   * 再マウントでは false にする（storageKey が viewMode ごとに独立しているため、POP 復元は
   * 「そのモードを最後に離れた時点」の古い値になり得る。以後はアンカーを優先する）
   */
  allowPopRestore?: boolean;
  /** 0件のときに出す内容。省略時は作品一覧向けの既定文言 */
  emptyState?: ReactNode;
  /**
   * 表示形式を /contents の viewMode と独立に指定する（詳細ページの作品一覧用）。
   * 指定時はストアの viewMode を使わず、'gallery' は ContentGalleryCell、'card' は ContentCard を描画する。
   * 未指定なら従来どおりストアの viewMode に従う。マウント中に変える場合は呼び出し側が
   * key={layout} で ContentList ごと再マウントすること（List コンポーネントと CSS 変数を切り替えるため）
   */
  layout?: 'card' | 'gallery';
}

// VirtuosoGrid の List/Item はコンポーネント外で定義し参照を安定させる。
// 列数とサムネの収め方（--ta-thumb-fit）は祖先が渡す CSS 変数で決まるため、設定が変わっても
// className は不変で済み components の参照は永久に安定する
// （useMemo で作り直すと List が再マウントされ測定がリセットされる）
const GridList = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
  <div ref={ref} {...props} className='ta-content-grid' />
));
GridList.displayName = 'GridList';
const GridItem = (props: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />;
// components は毎レンダー新しいオブジェクトにすると List が再マウントされるためモジュール定数にする
const GRID_COMPONENTS = { List: GridList, Item: GridItem };
const GALLERY_COMPONENTS = { List: GalleryGridList, Item: GridItem };

const ContentList = ({
  products,
  isLoading,
  hasMore,
  loadMore,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,

  onDownload,
  storageKey,
  cacheKey,
  allowPopRestore = true,
  emptyState,
  layout
}: ContentListProps) => {
  const { maturityRatings } = useMasterData();
  // カードごとの find() を避けるため、maturity ID → 名前の Map を事前構築する
  const maturityNameById = useMemo(
    () => new Map(maturityRatings.map((m) => [m.id, m.name])),
    [maturityRatings]
  );
  const list = useMemo(() => products ?? [], [products]);
  const allIds = useMemo(() => list.map((p) => String(p.id)), [list]);

  const storeViewMode = useContentsViewValue(selectViewMode);
  const viewMode = layout ?? storeViewMode;
  const showTitle = useContentsViewValue(selectTileShowTitle);
  const showBadge = useContentsViewValue(selectTileShowBadge);

  // 列数・余白・角丸・fit は callback ref 経由でグリッドルートへ直接 DOM 書き込みする
  // （useContentsViewVars 参照。これらの値を変えても ContentList は再レンダーしない）
  const attachGrid = useContentsViewVars(layout ? 'card' : undefined);

  // undefined=未解決(useLayoutEffect前) / null=要素なし / HTMLElement=取得成功
  // useMemo はDOMコミット前（レンダーフェーズ）に実行されるため初回は必ずnullになる。
  // useLayoutEffect はDOMコミット後・ペイント前に実行されるため正しく取得できる。
  const [scrollContainer, setScrollContainer] = useState<HTMLElement | null | undefined>(undefined);
  // scrollTop の直接代入用。useState の戻り値は react-hooks/immutability でミューテーション禁止のため、
  // 同じ DOM 要素を指す ref 経由で書き込む（customScrollParent への受け渡しは state 側を使用）
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = document.getElementById('main-scroll-container');
    scrollContainerRef.current = el;
    setScrollContainer(el);
  }, []);

  // VirtuosoGrid の初期計測が完了するまで false（スピナーを表示）
  // readyStateChanged が発火したタイミングで true にしてグリッドを表示する
  const [isGridReady, setIsGridReady] = useState(false);

  // products が空にリセットされたとき（フィルター変更時）isGridReady をリセット
  // レンダーフェーズで setState すると VirtuosoGrid の readyStateChanged と競合して無限ループになるため useEffect に移動
  useEffect(() => {
    if (list.length === 0) {
      setIsGridReady(false);
    }
  }, [list.length]);

  const scrollState = useContentListScrollState(storageKey, list.length, scrollContainerRef);
  // storageKey は viewMode ごとに独立している（grid-state:<cacheKey>:<mode>）ため、POP 復元
  // （sessionStorage）は「そのモードを最後に離れた時点」の値であり、表示形式を何度も行き来した
  // セッションでは直近の位置より古くなり得る。allowPopRestore=false（viewMode 切替による
  // 再マウント）のときは POP 復元を無視し、常にアンカー（今の cacheKey で最後に見えていた index）
  // を使う。POP 復元は「このページに来た最初の一度」（ブラウザ「戻る」相当）だけに限定する
  const restoreStateFrom = allowPopRestore ? scrollState.restoreStateFrom : null;

  // 表示形式（viewMode）切替で ContentList ごと再マウントされたときの初期表示位置。
  // Virtuoso が初期化時のみ参照する値のため ref で一度だけ確定する（restoreStateFrom と同じ扱い）。
  // rangeChanged を渡すと Virtuoso 内部が毎回 initialTopMostItemIndex を解決しようとし、
  // undefined だと `t.index` の参照で例外になるため、アンカー無しの場合も 0（先頭）を明示する
  const initialTopMostItemIndexRef = useRef<number>(
    !restoreStateFrom && cacheKey ? (getContentsListAnchorIndex(cacheKey) ?? 0) : 0
  );

  const handleRangeChanged = useCallback(
    (range: ListRange) => {
      if (cacheKey) setContentsListAnchor(cacheKey, range.startIndex);
    },
    [cacheKey]
  );

  const { handleCardClick } = selection;
  // ゴミ箱にはカードを開く先が無いので、最初の1クリックから選択に倒す
  // （既定のままだと handleCardClick が false を返し、遷移も選択も起きずに終わる）
  const alwaysToggle = useContentsListScope() === 'trash';
  const onSelect = useCallback(
    (id: string, idx: number, _: string[], e: React.MouseEvent) =>
      handleCardClick(id, idx, allIds, e, { alwaysToggle }),
    [handleCardClick, allIds, alwaysToggle]
  );

  const itemContent = useCallback(
    (index: number) => {
      const p = list[index];
      const maturityName = maturityNameById.get(p.maturity) ?? p.maturity;
      const rowProps = {
        product: p,
        selection: {
          isSelected: selection.isSelected(String(p.id)),
          selectionModeRef: selection.selectionModeRef,
          index,
          onSelect,
          onAddToSelection: selection.addToSelection
        },
        onDelete,
        onRestore,
        onPermanentDelete,
        onShowVariants,
        onDownload
      };
      if (viewMode === 'gallery')
        return <ContentGalleryCell {...rowProps} maturityName={maturityName} />;
      if (viewMode === 'list') return <ContentRow {...rowProps} maturityName={maturityName} />;
      if (viewMode === 'compact') return <ContentRowCompact {...rowProps} />;
      if (viewMode === 'tile') {
        return (
          <ContentTile
            {...rowProps}
            maturityName={maturityName}
            showTitle={showTitle}
            showBadge={showBadge}
          />
        );
      }
      return <ContentCard {...rowProps} maturityName={maturityName} />;
    },
    [
      list,
      maturityNameById,
      selection,
      onSelect,
      onDelete,
      onRestore,
      onPermanentDelete,
      onShowVariants,
      onDownload,
      viewMode,
      showTitle,
      showBadge
    ]
  );

  if (list.length === 0 && !isLoading) {
    return emptyState ?? <ContentsEmptyState />;
  }

  // useLayoutEffect 実行前はスケルトンのみ表示（VirtuosoGrid のマウント前）
  if (scrollContainer === undefined) {
    return <ContentListSkeleton layout={layout} />;
  }

  // 取得中（isLoading は条件を変えた瞬間から true。useInfiniteContents 参照）と、
  // グリッドの初期計測が終わるまでの両方をスケルトンで覆う。どちらの状態でも
  // VirtuosoGrid 側の高さはほぼ 0（list が空／未計測）なので下に空白は伸びない
  const showSkeleton = (isLoading && list.length === 0) || (list.length > 0 && !isGridReady);

  return (
    <div className='relative'>
      {/* スケルトンは絶対配置でグリッドに重ねる。通常フローに置くと VirtuosoGrid を
          画面外へ押し出してしまい、初期計測（readyStateChanged）が永久に走らず
          スケルトンから抜けられなくなる。グリッドルートの外に出すのは、スケルトンが
          自前で .ta-view-outer-pad と CSS 変数を持つため（中だと外周余白が二重になる） */}
      {showSkeleton && (
        <div className='absolute inset-x-0 top-0 z-10'>
          <ContentListSkeleton layout={layout} />
        </div>
      )}
      <div
        ref={attachGrid}
        data-contents-grid
        className='ta-view-outer-pad'
        data-selection-mode={selection.selectionMode ? 'true' : undefined}
      >
        <div style={{ visibility: isGridReady ? 'visible' : 'hidden' }}>
          <VirtuosoGrid
            customScrollParent={scrollContainer ?? undefined}
            totalCount={list.length}
            restoreStateFrom={restoreStateFrom}
            // eslint-disable-next-line react-hooks/refs -- 同上（アンカーからの初期位置も初期化時のみ参照）
            initialTopMostItemIndex={initialTopMostItemIndexRef.current}
            rangeChanged={handleRangeChanged}
            stateChanged={scrollState.onStateChanged}
            readyStateChanged={(ready) => {
              if (!ready) return;
              // restoreStateFrom と同じ理由で、POP 復元を許可しないマウントでは scrollTop の
              // 直接適用も行わない（アンカー由来の initialTopMostItemIndex に任せる）
              if (allowPopRestore) scrollState.applyRestoredScrollTopIfNeeded();
              if (!isGridReady) setIsGridReady(true);
            }}
            endReached={hasMore && loadMore ? loadMore : undefined}
            components={layout === 'gallery' ? GALLERY_COMPONENTS : GRID_COMPONENTS}
            itemContent={itemContent}
          />
        </div>
        {/* 「読み込み中...」は無限スクロールの追加読み込み専用。条件変更時（list が空）は
            スケルトンが出ているので、その上に重ねて出さない */}
        {list.length > 0 && isLoading && isGridReady && (
          <div
            className='flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground'
            data-testid='loading-more'
          >
            <BrandSpinner size={16} />
            読み込み中...
          </div>
        )}
      </div>
    </div>
  );
};

export default ContentList;
