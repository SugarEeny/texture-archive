import type { ReactNode } from 'react';
import { PageNumberInput } from './PageNumberInput';
import { ViewerFloatingPanel } from './ViewerFloatingPanel';
import { ViewerSeekBar } from './ViewerSeekBar';
import { ViewerFileChip } from '../viewer/list/ViewerFileChip';
import { ViewerZoomCluster } from './ViewerZoomCluster';
import { ViewerPageActionButtons, type SpreadSelectProps } from './ViewerPageActionButtons';
import { MiniPlayer } from '../MiniPlayer';
import { FLOATING_DIVIDER } from './floatingMenuStyles';
import type { BookmarkMarkState } from './bookmarkMark';
import type { ViewerDirection, ViewerZoomMode } from '../../types/viewer';

interface Props {
  pageNumber: number;
  totalPages: number;
  displayPages?: readonly number[];
  sliderDir: ViewerDirection;
  visible: boolean;
  onGoto: (page: number) => void;
  sliderValue?: number;
  fileChip?: { onOpen: () => void };
  /**
   * ページ番号の隣に並べる追加のチップと、パネルの上に積む帯（差分グループ・psd のレイヤー）。
   * どちらも無ければ渡さない
   */
  extras?: { chips: ReactNode; above: ReactNode | null };
  onOpenPageInfo: () => void;
  onOpenPageAttributes: () => void;
  bookmarkMark: BookmarkMarkState;
  /** 見開きの左右選択中だけ渡す（ViewerPageActionButtons のポップメニューを駆動する） */
  spreadSelect?: SpreadSelectProps;
  zoomMode: ViewerZoomMode;
  effectiveScalePercent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomMode: (m: ViewerZoomMode) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  showFullscreen?: boolean;
  showRotate?: boolean;
  rotated?: boolean;
  onToggleRotate?: () => void;
  /**
   * compact=true: スマホ横画面用。ズーム/全画面をシークバー上の1行に移し、区切り線・下段を廃止。
   * ViewerFloatingPanel へ中継し safe-area / 端余白も揃える。
   */
  compact?: boolean;
}

export function ViewerFloatingBottomPanel({
  pageNumber,
  totalPages,
  displayPages,
  sliderDir,
  visible,
  onGoto,
  sliderValue,
  fileChip,
  extras,
  onOpenPageInfo,
  onOpenPageAttributes,
  bookmarkMark,
  spreadSelect,
  zoomMode,
  effectiveScalePercent,
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onSetZoomMode,
  isFullscreen,
  onToggleFullscreen,
  showFullscreen = true,
  showRotate = false,
  rotated = false,
  onToggleRotate,
  compact = false
}: Props) {
  // チップは右のボタン群と同じ ghost Button（左右に px-3 を持つ）なので、間隔も右と同じ gap-1 で並べる
  const pageInfo = (
    <div className='flex min-w-0 items-center gap-3'>
      <PageNumberInput
        pageNumber={pageNumber}
        totalPages={totalPages}
        onGoto={onGoto}
        displayPages={displayPages}
      />
      {(extras?.chips || fileChip) && (
        <div className='flex items-center gap-1'>
          {extras?.chips}
          {fileChip && <ViewerFileChip onClick={fileChip.onOpen} title='ギャラリーを開く' />}
        </div>
      )}
    </div>
  );

  const pageActionButtons = (
    <ViewerPageActionButtons
      bookmarkMark={bookmarkMark}
      onOpenPageInfo={onOpenPageInfo}
      onOpenPageAttributes={onOpenPageAttributes}
      spreadSelect={spreadSelect}
    />
  );

  const seekbar = totalPages > 0 && (
    <ViewerSeekBar
      dir={sliderDir === 'rtl' ? 'rtl' : 'ltr'}
      min={1}
      max={totalPages}
      step={1}
      value={sliderValue ?? pageNumber}
      onValueChange={onGoto}
    />
  );

  const zoomCluster = (
    <ViewerZoomCluster
      zoomMode={zoomMode}
      effectiveScalePercent={effectiveScalePercent}
      canZoomIn={canZoomIn}
      canZoomOut={canZoomOut}
      onZoomIn={onZoomIn}
      onZoomOut={onZoomOut}
      onSetZoomMode={onSetZoomMode}
      isFullscreen={isFullscreen}
      onToggleFullscreen={onToggleFullscreen}
      showFullscreen={showFullscreen}
      showRotate={showRotate}
      rotated={rotated}
      onToggleRotate={onToggleRotate}
    />
  );

  if (compact) {
    return (
      <ViewerFloatingPanel visible={visible} compact above={extras?.above}>
        <div className='flex items-center justify-between gap-2'>
          {pageInfo}
          <div className='flex items-center gap-1'>
            {pageActionButtons}
            {zoomCluster}
          </div>
        </div>
        {seekbar}
        <MiniPlayer variant='floating' compact />
      </ViewerFloatingPanel>
    );
  }

  return (
    <ViewerFloatingPanel visible={visible} above={extras?.above}>
      <div className='flex flex-col gap-3'>
        <div className='flex items-center justify-between'>
          {pageInfo}
          {pageActionButtons}
        </div>
        {seekbar}
      </div>
      <div className={`flex items-center gap-2 border-t ${FLOATING_DIVIDER} pt-3`}>
        {/* 左下=ミニプレイヤー（非アクティブ時は null でスペーサーのみ）/ 右=ズーム群。
            relative を足さない（ミニプレイヤーのキューは anchor='container' でパネル面を
            基準に上へ開く。ViewerAnchoredMenu の JSDoc 参照） */}
        <div className='min-w-0 flex-1'>
          <MiniPlayer variant='floating' />
        </div>
        {zoomCluster}
      </div>
    </ViewerFloatingPanel>
  );
}
