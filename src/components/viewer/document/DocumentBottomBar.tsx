import { Bookmark, Search } from 'lucide-react';
import { MiniPlayer } from '../../MiniPlayer';
import type { NativeFullscreenApi } from '../../../hooks/viewer/useNativeFullscreen';
import { formatDocumentPageLabel } from '../../../utils/document/infoSlots';
import type { DocumentViewerSettings } from '../../../utils/document/viewerSettings';
import { FloatingMenuButton } from '../FloatingMenuButton';
import { FLOATING_DIVIDER, FLOATING_TEXT_MUTED, FLOATING_TEXT_STRONG } from '../floatingMenuStyles';
import { ViewerFileChip } from '../list/ViewerFileChip';
import { ViewerFloatingPanel } from '../ViewerFloatingPanel';
import { ViewerSeekBar } from '../ViewerSeekBar';
import { DocumentControlsCluster } from './DocumentControlsCluster';

interface DocumentBottomBarProps {
  visible: boolean;
  globalPage: number;
  /** 見開きの2ページ目。単ページ / 文書末尾では null */
  secondPage?: number | null;
  totalPages: number;
  /** false のとき総ページ数に「約」を付す（実測未確定チャンクを含む場合） */
  isTotalExact: boolean;
  /** 0〜100 */
  progressPercent: number;
  /**
   * false のときページ数を出さず進捗率だけを見せる（連続スクロールで進捗表示=% のとき）。
   * ページ送りモードでは常に true。
   */
  showPageNumbers?: boolean;
  /** スライダー操作で位置ジャンプ */
  onSeekPercent: (percent: number) => void;
  /** ギャラリー（目次・しおり）を開く */
  onOpenToc: () => void;
  onOpenSearch: () => void;
  /** 現在ページに点しおり */
  onAddBookmark: () => void;
  settings: DocumentViewerSettings;
  onChangeSettings: (patch: Partial<DocumentViewerSettings>) => void;
  fullscreen: NativeFullscreenApi;
  /** compact=true: スマホ横画面。操作群を上段へ集約し下段・区切り線を廃止（画像ビューアーと同方針） */
  compact?: boolean;
}

/**
 * 文章ビューアーの下部フローティングバー。画像ビューアー（ViewerFloatingBottomPanel）と同構成:
 * 上段=位置 + ギャラリー + しおり/検索 / 中段=シーク / 下段=ミニプレイヤー + 表示操作群。
 * 設定ボタンは上部バー（ViewerFloatingTopBar）にあるためここには置かない。
 */
export function DocumentBottomBar({
  visible,
  globalPage,
  secondPage = null,
  totalPages,
  isTotalExact,
  progressPercent,
  showPageNumbers = true,
  onSeekPercent,
  onOpenToc,
  onOpenSearch,
  onAddBookmark,
  settings,
  onChangeSettings,
  fullscreen,
  compact = false
}: DocumentBottomBarProps) {
  const totalLabel = isTotalExact ? `/ ${totalPages}` : `/ 約${totalPages}`;
  const percentLabel = `${Math.round(progressPercent)}%`;

  const position = showPageNumbers ? (
    <span className='flex items-baseline gap-1.5'>
      <span className={`${FLOATING_TEXT_STRONG} text-2xl font-extrabold leading-none`}>
        {formatDocumentPageLabel(globalPage, secondPage, settings.writingMode)}
      </span>
      <span className={`${FLOATING_TEXT_MUTED} text-xs`}>{totalLabel}</span>
      <span className={`${FLOATING_TEXT_MUTED} ml-1 text-xs tabular-nums`}>{percentLabel}</span>
    </span>
  ) : (
    <span className={`${FLOATING_TEXT_STRONG} text-2xl font-extrabold leading-none tabular-nums`}>
      {percentLabel}
    </span>
  );

  const pageInfo = (
    <div className='flex min-w-0 items-center gap-3'>
      {position}
      <ViewerFileChip onClick={onOpenToc} title='目次・ブックマークを開く' />
    </div>
  );

  const actions = (
    <div className='flex items-center gap-1'>
      <FloatingMenuButton
        icon={<Bookmark className='size-5' />}
        label='ブックマークを追加'
        iconOnly
        onClick={onAddBookmark}
      />
      <FloatingMenuButton
        icon={<Search className='size-5' />}
        label='検索'
        iconOnly
        onClick={onOpenSearch}
      />
    </div>
  );

  const seekbar = (
    <ViewerSeekBar
      // 縦書き(vertical-rl)は RTL。シークバーも右=先頭 / 左=末尾に反転する（漫画ビューアーと同パターン）
      dir={settings.writingMode === 'vertical' ? 'rtl' : 'ltr'}
      min={0}
      max={100}
      step={1}
      value={progressPercent}
      onValueChange={onSeekPercent}
    />
  );

  const cluster = (
    <DocumentControlsCluster
      settings={settings}
      onChange={onChangeSettings}
      fullscreen={fullscreen}
    />
  );

  if (compact) {
    return (
      <ViewerFloatingPanel visible={visible} compact>
        <div className='flex items-center justify-between gap-2'>
          {pageInfo}
          <div className='flex items-center gap-1'>
            {actions}
            {cluster}
          </div>
        </div>
        {seekbar}
        <MiniPlayer variant='floating' compact />
      </ViewerFloatingPanel>
    );
  }

  return (
    <ViewerFloatingPanel visible={visible}>
      <div className='flex flex-col gap-3'>
        <div className='flex items-center justify-between'>
          {pageInfo}
          {actions}
        </div>
        {seekbar}
      </div>
      <div className={`flex items-center gap-2 border-t ${FLOATING_DIVIDER} pt-3`}>
        {/* 左下=ミニプレイヤー（非再生時は null でスペーサーのみ）/ 右=表示操作群。
            relative を足さない（ミニプレイヤーのキューは anchor='container' でパネル面を
            基準に上へ開く。ViewerAnchoredMenu の JSDoc 参照） */}
        <div className='min-w-0 flex-1'>
          <MiniPlayer variant='floating' />
        </div>
        {cluster}
      </div>
    </ViewerFloatingPanel>
  );
}
