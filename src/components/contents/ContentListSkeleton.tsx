import { useContentsViewValue } from '../../hooks/useContentsViewValue';
import { useContentsViewVars } from '../../hooks/useContentsViewVars';
import type { ContentsViewSettings } from '../../types/contentsView';
import { GALLERY_GRID_CLASS_NAME } from './GalleryGridList';

/**
 * 作品一覧のローディング表示（スケルトン）。
 *
 * ContentList と同じ骨格（.ta-view-outer-pad > .ta-content-grid）を組み、列数・余白・角丸は
 * useContentsViewVars が書き込む CSS 変数に任せる。こうしておくと表示設定を変えても実カードと
 * 寸法がずれない。1件ぶんの形だけを viewMode ごとに出し分ける。
 */

// セレクタはモジュールレベル定数（インライン関数だと useSyncExternalStore が毎レンダー再購読する）
const selectViewMode = (v: ContentsViewSettings) => v.viewMode;
const selectTileShowTitle = (v: ContentsViewSettings) => v.tile.showTitle;

/** 塗りは bg-muted（凹み面）。点滅は SVG ではなく div に当てる（react-performance.md） */
const Block = ({ className, testId }: { className: string; testId?: string }) => (
  <div className={`bg-muted animate-pulse ${className}`} data-testid={testId} />
);

const CardItem = () => (
  <div className='rounded-xl border border-border bg-card overflow-hidden'>
    <Block className='aspect-video' />
    <div className='flex flex-col gap-2 p-3'>
      <Block className='h-4 w-4/5 rounded-sm' />
      <Block className='h-3 w-2/5 rounded-sm' />
    </div>
  </div>
);

/* リスト / コンパクトは本物の行（ContentRow / ContentRowCompact）と同じく行自身を @container にし、
   幅 560px 未満で狭い幅の形へ切り替える（@max-* は子孫にだけ付ける。自分の幅では効かない）。
   狭い幅のサムネは 108px（日付の下の空きを埋める。ContentRow と同じ）。高さは本物と同じになるよう各段の高さを写す（狭い幅: リスト 152px / コンパクト 53px）。VirtuosoGrid の等高のため */
const RowItem = () => (
  <div
    data-testid='content-list-skeleton-row'
    className='@container flex items-stretch gap-3 border-b border-border p-3'
  >
    <Block
      testId='content-list-skeleton-row-thumb'
      className='size-28 @max-[560px]:size-27 shrink-0 rounded-xl'
    />
    <div
      data-testid='content-list-skeleton-row-wide'
      className='flex flex-1 min-w-0 flex-col gap-2 @max-[560px]:hidden'
    >
      <Block className='h-4 w-16 rounded-sm' />
      <Block className='h-4 w-3/5 rounded-sm' />
      <Block className='h-3 w-2/5 rounded-sm' />
    </div>
    {/* 狭い幅: バッジ 15 / タイトル 2 行 40 + 作者 1.1rem / 作品タグ 22 / メタ 20（gap 4） */}
    <div
      data-testid='content-list-skeleton-row-narrow'
      className='hidden @max-[560px]:flex flex-1 min-w-0 flex-col gap-1'
    >
      <Block className='h-[15px] w-16 rounded-sm' />
      <div>
        <div className='flex h-10 flex-col justify-center gap-1.5'>
          <Block className='h-3.5 w-4/5 rounded-sm' />
          <Block className='h-3.5 w-3/5 rounded-sm' />
        </div>
        <div className='flex h-[1.1rem] items-center'>
          <Block className='h-3 w-2/5 rounded-sm' />
        </div>
      </div>
      <div className='flex h-5.5 items-center'>
        <Block className='h-4 w-1/2 rounded-sm' />
      </div>
      <div className='flex h-5 items-center'>
        <Block className='h-3 w-1/3 rounded-sm' />
      </div>
    </div>
  </div>
);

const CompactItem = () => (
  <div
    data-testid='content-list-skeleton-compact'
    className='@container flex items-center gap-3 border-b border-border px-3 py-2'
  >
    <Block className='size-8 shrink-0 rounded-sm' />
    {/* 狭い幅: タイトル 20 + 作者 16 の 2 行 */}
    <div
      data-testid='content-list-skeleton-compact-body'
      className='flex flex-1 min-w-0 items-center gap-3 @max-[560px]:flex-col @max-[560px]:items-start @max-[560px]:gap-0'
    >
      <div className='flex flex-1 min-w-0 items-center @max-[560px]:h-5 @max-[560px]:w-full @max-[560px]:flex-none'>
        <Block className='h-3.5 w-full rounded-sm' />
      </div>
      <div className='flex w-20 shrink-0 items-center @max-[560px]:h-4'>
        <Block className='h-3 w-full rounded-sm' />
      </div>
    </div>
  </div>
);

const TileItem = ({ showTitle }: { showTitle: boolean }) => (
  <div className='flex flex-col'>
    <Block className='w-full aspect-square ta-tile-radius' />
    {showTitle && (
      <Block className='mt-1 h-3 w-4/5 rounded-sm' testId='content-list-skeleton-title' />
    )}
  </div>
);

/** 詳細ページのギャラリー表示（ContentGalleryCell = タグのカードと同じ組み）の 1 件ぶん */
const GalleryItem = () => (
  <div className='flex flex-col gap-2 rounded-xl border border-border bg-card p-3'>
    <Block
      className='w-full aspect-square rounded-lg'
      testId='content-list-skeleton-gallery-thumb'
    />
    <Block className='h-4 w-4/5 rounded-sm' />
  </div>
);

interface ContentListSkeletonProps {
  /** 並べるプレースホルダーの数。既定は一覧の1ページ分（useInfiniteContents の pageSize と同値） */
  count?: number;
  /** ContentList の layout と同じ。指定時はストアの viewMode ではなくこの形で出す（詳細ページ用） */
  layout?: 'card' | 'gallery';
}

const ContentListSkeleton = ({ count = 20, layout }: ContentListSkeletonProps) => {
  const storeViewMode = useContentsViewValue(selectViewMode);
  const viewMode = layout ?? storeViewMode;
  const showTitle = useContentsViewValue(selectTileShowTitle);
  // 列数の計算も ContentList と同じく layout 指定時は card 基準に揃える
  const attachGrid = useContentsViewVars(layout ? 'card' : undefined);

  const renderItem = () => {
    if (viewMode === 'gallery') return <GalleryItem />;
    if (viewMode === 'list') return <RowItem />;
    if (viewMode === 'compact') return <CompactItem />;
    if (viewMode === 'tile') return <TileItem showTitle={showTitle} />;
    return <CardItem />;
  };

  return (
    <div
      ref={attachGrid}
      className='ta-view-outer-pad'
      data-testid='content-list-skeleton'
      aria-hidden='true'
    >
      <div className={layout === 'gallery' ? GALLERY_GRID_CLASS_NAME : 'ta-content-grid'}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} data-testid='content-list-skeleton-item'>
            {renderItem()}
          </div>
        ))}
      </div>
    </div>
  );
};

export default ContentListSkeleton;
