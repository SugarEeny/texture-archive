import { useState, useEffect, useRef } from 'react';
import { Content } from '../../types/ui';
import { ContentProgressBar } from '../ContentProgressBar';
import { TrackList } from './TrackList';
import { ProcessingOverlay } from './ProcessingOverlay';
import { CardVariantThumbnail } from './CardVariantThumbnail';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import { ThumbnailBadges } from './ThumbnailBadges';
import { NewContentBadge } from './NewContentBadge';
import { useProcessingStatus } from '../../hooks/useProcessingStatus';
import { useCardVariantCarousel } from '../../hooks/useCardVariantCarousel';
import { resolveActiveItem, type CardActiveItem } from '../../utils/cardActiveItem';
import { resolveInitialVariantIndex, setCardVariantMemberId } from '../../utils/cardVariantStore';
import {
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from '../../utils/contentTypeGroups';
import { getContentTypeGradientClass } from '../../utils/contentTypeVisual';
import { formatProgressLabel } from '../../utils/progressLabel';
import { cn } from '../../lib/utils';

interface CardThumbnailProps {
  product: Content;
  maturityName?: string;
  imgError: boolean;
  onImgError: () => void;
  onClick?: (e: React.MouseEvent, item?: CardActiveItem) => void;
  onSeek?: (positionPercent: number, item?: CardActiveItem) => void;
  formatSeekLabel?: (positionPercent: number, item?: CardActiveItem) => string | null;
  onSeekFile?: (fileIndex: number, ms: number, seek: boolean, item?: CardActiveItem) => void;
  onSelectIntent?: (e?: React.MouseEvent) => boolean;
  onTrackContextMenu?: (fileIndex: number) => void;
  /** カードのコンテキストメニューを開いているか。開いている間は TrackList を閉じない */
  menuOpen?: boolean;
}

export function CardThumbnail({
  product,
  maturityName,
  imgError,
  onImgError,
  onClick,
  onSeek,
  formatSeekLabel,
  onSeekFile,
  onSelectIntent,
  onTrackContextMenu,
  menuOpen = false
}: CardThumbnailProps) {
  const [trackListOpen, setTrackListOpen] = useState(false);
  const thumbRef = useRef<HTMLDivElement>(null);
  const showPlaceholder = !product.thumbnailUrl || imgError;
  const processingInfo = useProcessingStatus(product.id);

  // バリアント切替: index=0 は本体、index>0 は variantGroup[index] を参照する
  const variantGroup = product.variantGroup ?? [];
  const showCarousel = variantGroup.length > 1;
  // 初期位置は cardVariantStore から復元する（仮想リストのアンマウント・ビューアー往復をまたいで維持）
  const carousel = useCardVariantCarousel(
    thumbRef,
    showCarousel ? variantGroup.length : 0,
    resolveInitialVariantIndex(product)
  );
  const activeItem = resolveActiveItem(product, showCarousel ? carousel.index : 0);
  // 時間軸メディア（動画/音声）はトラックリスト・シークの扱いが共通
  const isActiveTimedMedia =
    isVideoContentType(activeItem.contentTypeId) || isAudioContentType(activeItem.contentTypeId);
  const isActiveMultiTrack = isActiveTimedMedia && activeItem.fileCount > 1;
  // 文章は総文字数（ContentFile.length）が入って初めて % → 文字オフセットへ変換できる
  const canSeekActive =
    isImageContentType(activeItem.contentTypeId) ||
    (isActiveTimedMedia && activeItem.fileCount === 1) ||
    (isTextContentType(activeItem.contentTypeId) && activeItem.currentFileLength != null);

  // TrackList が開いている間だけ外側のタップ / クリックを監視して閉じる（メニュー項目の押下は除く）
  useEffect(() => {
    if (!trackListOpen || menuOpen) return;
    const handler = (e: PointerEvent) => {
      if (thumbRef.current && !thumbRef.current.contains(e.target as Node)) {
        setTrackListOpen(false);
      }
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [trackListOpen, menuOpen]);

  // バリアント切替（スワイプ/矢印/ホイールいずれの経路でも）のたびに TrackList を閉状態へ戻す。
  // 前のバリアントで開いていた状態を引き継ぐと、行がサムネイルのほぼ全域を覆ったまま残り、
  // 次の単発タップが「サムネ背景への tap-to-toggle」ではなく「特定の行への tap」として
  // 着地して onSeekFile が誤発火する（詳細画面が開く）ため。
  // useEffect 内の setState は react-hooks/set-state-in-effect に抵触するため、
  // 「render 中に前回値と比較して調整する」React 公式パターンで表現する
  // （docs/lessons.md「set-state-in-effect の回避」/ useInfiniteContents.ts の prevCacheKey と同型）。
  const [prevCarouselIndex, setPrevCarouselIndex] = useState(carousel.index);
  if (prevCarouselIndex !== carousel.index) {
    setPrevCarouselIndex(carousel.index);
    setTrackListOpen(false);
  }

  // 仮想リスト（VirtuosoGrid）は data index でカードを再利用するため、同一インスタンスへ
  // 別作品が流れ込むことがある。その場合は前作品の表示位置を引き継がず、新しい作品の
  // 保存値から引き直す（上と同じ「render 中に前回値と比較して調整する」パターン）
  const { setIndex: setCarouselIndex } = carousel;
  const [prevProductId, setPrevProductId] = useState(product.id);
  if (prevProductId !== product.id) {
    setPrevProductId(product.id);
    setCarouselIndex(resolveInitialVariantIndex(product));
    setTrackListOpen(false);
  }

  // 表示中バリアントの保存（本体表示は null＝エントリ削除）。保存済みメンバーが
  // 削除済みだった場合も resolveInitialVariantIndex が 0 を返すのでここで掃除される
  const activeVariantId =
    showCarousel && carousel.index > 0 ? (variantGroup[carousel.index]?.id ?? null) : null;
  useEffect(() => {
    if (!showCarousel) return;
    setCardVariantMemberId(product.id, activeVariantId);
  }, [showCarousel, product.id, activeVariantId]);

  // PC: マウスがサムネから離れたら閉じる。タッチは指を離しただけで pointerleave が来るので対象外。
  // メニューを開くと body の pointer-events が切られて pointerleave が来るため、その間も対象外
  const handlePointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && !menuOpen) setTrackListOpen(false);
  };

  const progressLabel = formatProgressLabel({
    contentTypeId: activeItem.contentTypeId,
    lastReadPosition: activeItem.lastReadPosition,
    lastReadFileIndex: activeItem.lastReadFileIndex,
    currentFileLength: activeItem.currentFileLength,
    fileCount: activeItem.fileCount
  });

  // サムネクリック = アクティブアイテム（本体 or 選択中バリアント）を続きから開く
  // 複数トラックの動画・音声: 選択モード優先、それ以外は TrackList を開く（PC / SP 共通）
  const handleThumbClick = (e: React.MouseEvent) => {
    if (carousel.consumeSuppressedClick()) {
      // スワイプ由来の合成クリックが親<article>の onClick（詳細ページ遷移）まで
      // 伝播してしまうのを防ぐ（早期returnのみだと親へバブルしていた）
      e.stopPropagation();
      return;
    }
    if (onSelectIntent?.(e)) return;
    if (isActiveMultiTrack) {
      e.stopPropagation();
      setTrackListOpen((o) => !o);
      return;
    }
    onClick?.(e, activeItem);
  };

  return (
    <div
      ref={thumbRef}
      data-testid='card-thumbnail'
      className='group/thumb relative aspect-video bg-muted overflow-hidden flex items-center justify-center'
      onClick={handleThumbClick}
      onPointerLeave={handlePointerLeave}
    >
      {showCarousel ? (
        <CardVariantThumbnail
          members={variantGroup}
          index={carousel.index}
          isFirst={carousel.isFirst}
          isLast={carousel.isLast}
          onPrev={carousel.goPrev}
          onNext={carousel.goNext}
          showArrows={!trackListOpen}
          hoverOverlayHidden={!!processingInfo}
          dragDx={carousel.dragDx}
          isDragging={carousel.isDragging}
        />
      ) : showPlaceholder ? (
        <ContentTypePlaceholder contentTypeId={activeItem.contentTypeId} iconSize={52} />
      ) : (
        <img
          src={product.thumbnailUrl ?? ''}
          alt={product.title}
          draggable={false}
          className={cn(
            'w-full h-full ta-thumb-fit',
            getContentTypeGradientClass(activeItem.contentTypeId)
          )}
          onError={onImgError}
        />
      )}
      {!showCarousel && (
        // 一律のホバー暗転（拡大/ぼかし/ボタンは廃止）。透明領域が下層のクリックを奪わないよう pointer-events-none
        // カルーセル表示中は CardVariantThumbnail 自身が暗転レイヤーを持つ（矢印を暗転の影響から除外するため）
        <div
          data-testid='hover-overlay'
          className={cn(
            'absolute inset-0 bg-black/0 group-hover/thumb:bg-black/20 transition-colors duration-200 pointer-events-none',
            processingInfo && 'hidden'
          )}
        />
      )}
      {isActiveMultiTrack && (
        <TrackList
          files={activeItem.files}
          isAudio={isAudioContentType(activeItem.contentTypeId)}
          lastReadFileIndex={activeItem.lastReadFileIndex}
          onSeekFile={(fileIndex, ms, seek) => onSeekFile?.(fileIndex, ms, seek, activeItem)}
          open={trackListOpen}
          onSelectIntent={onSelectIntent}
          onTrackContextMenu={onTrackContextMenu}
        />
      )}
      {/* 進捗バー（下 4px）の上。判定は本体で、カルーセルの表示中バリアントではない。
          z-index は付けない（TrackList / ProcessingOverlay が覆い、吹き出しが手前に出る）。
          DOM で進捗バーより前に置き、シーク領域のクリックを奪わない（pointer-events-none） */}
      <NewContentBadge item={product} tone='on-art' className='absolute bottom-2.25 left-1.5' />
      <ContentProgressBar
        progressPercent={activeItem.progressPercent}
        isCompleted={activeItem.isCompleted}
        positionPercent={activeItem.positionPercent}
        label={progressLabel}
        onSeek={canSeekActive && onSeek ? (pct) => onSeek(pct, activeItem) : undefined}
        formatSeekLabel={
          canSeekActive && formatSeekLabel ? (pct) => formatSeekLabel(pct, activeItem) : undefined
        }
        files={activeItem.files.length > 0 ? activeItem.files : undefined}
        onSelectIntent={onSelectIntent}
      />
      <ThumbnailBadges
        contentTypeId={activeItem.contentTypeId}
        maturityId={product.maturity}
        maturityName={maturityName}
        trackCount={isActiveMultiTrack ? activeItem.fileCount : undefined}
        className='absolute top-1.5 left-1.5'
      />
      {processingInfo && <ProcessingOverlay info={processingInfo} />}
    </div>
  );
}
