import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { VariantGroupMember } from '../../types/ui';
import { cn } from '../../lib/utils';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import { resolveCardVariantLabels } from '../../utils/variantDisplay';
import { getContentTypeGradientClass } from '../../utils/contentTypeVisual';

interface CardVariantThumbnailProps {
  members: VariantGroupMember[];
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** トラックリスト表示中など、矢印を隠したい場合に false を渡す（既定 true） */
  showArrows?: boolean;
  /** 処理中オーバーレイ表示中など、暗転を隠したい場合に true を渡す（既定 false） */
  hoverOverlayHidden?: boolean;
  /** 指追従ドラッグ中の横オフセット(px)。useCardVariantCarousel.dragDx を渡す（既定 0） */
  dragDx?: number;
  /** 指追従ドラッグ中フラグ。true の間は transition を切って指に即応させる（既定 false） */
  isDragging?: boolean;
}

/**
 * 一覧カードのサムネイル上でバリアント（本体+バリアント）をスライド切替表示する。
 * トラックは各スライド width:100% の flex row。トラック自身の border-box 幅は
 * 常にコンテナ幅と一致するため、translateX(calc(-index*100% + dragDx px)) で
 * 「1スライド=コンテナ幅ぶんの離散位置 + 指追従オフセット」を表現する。
 * ドラッグ中（isDragging）は transition を none にして指に遅延なく追従させ、
 * リリースで dragDx=0 + transition 復帰 → 確定 index 位置へ1本のスナップアニメになる。
 * ホバー暗転レイヤーは矢印ボタンより先にDOM配置する（同一スタッキングコンテキストでは
 * 後続要素が上に描画されるため、矢印だけ暗転の影響を受けずに最前面へ出せる）。
 */
export function CardVariantThumbnail({
  members,
  index,
  isFirst,
  isLast,
  onPrev,
  onNext,
  showArrows = true,
  hoverOverlayHidden = false,
  dragDx = 0,
  isDragging = false
}: CardVariantThumbnailProps) {
  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    onPrev();
  };
  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    onNext();
  };
  // サムネ無しスライドはアイコンだけでは「どのバリアントか」分からないため、アイコン下にラベルを添える
  const labels = resolveCardVariantLabels(members);

  return (
    <div className='absolute inset-0 overflow-hidden'>
      <div
        data-testid='variant-track'
        className='flex h-full motion-reduce:transition-none'
        style={{
          transform: `translateX(calc(${index * -100}% + ${dragDx}px))`,
          // 急速に立ち上がり、終盤は緩やかに着地するイージング（ease-out-expo）。
          // ドラッグ中は none にして指追従を遅延なく反映する
          transition: isDragging ? 'none' : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {members.map((m, i) =>
          m.thumbnailUrl ? (
            <img
              key={m.id}
              src={m.thumbnailUrl}
              alt={m.title}
              draggable={false}
              className={cn(
                'w-full h-full flex-shrink-0 ta-thumb-fit',
                getContentTypeGradientClass(m.contentTypeId)
              )}
            />
          ) : (
            <div key={m.id} className='w-full h-full flex-shrink-0'>
              <ContentTypePlaceholder
                contentTypeId={m.contentTypeId}
                iconSize={52}
                caption={labels[i]}
              />
            </div>
          )
        )}
      </div>
      <div
        data-testid='hover-overlay'
        className={cn(
          'absolute inset-0 bg-black/0 group-hover/thumb:bg-black/20 transition-colors duration-200 pointer-events-none',
          hoverOverlayHidden && 'hidden'
        )}
      />
      {showArrows && !isFirst && (
        <button
          type='button'
          aria-label='前のバリアント'
          onClick={handlePrev}
          className='absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 opacity-0 group-hover/thumb:opacity-100 touch:opacity-100 hover:scale-110 transition-all text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]'
        >
          <ChevronLeft size={36} strokeWidth={2.5} />
        </button>
      )}
      {showArrows && !isLast && (
        <button
          type='button'
          aria-label='次のバリアント'
          onClick={handleNext}
          className='absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 opacity-0 group-hover/thumb:opacity-100 touch:opacity-100 hover:scale-110 transition-all text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]'
        >
          <ChevronRight size={36} strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
