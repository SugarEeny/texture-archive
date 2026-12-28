/**
 * 責務: ギャラリー「属性」タブのページサムネイル仮想化グリッド（選択・バッジ表示の配線）
 * 利用元: ViewerAttributeListBody
 * 依存: ViewerThumbnailVirtuosoGrid（仮想化の殻）/ ViewerAttributeThumbItem（サムネ1枚）/
 *       useSweepSelection（ドラッグでページを選択する）
 * 注意: 選択状態（selected）・バッジ（badges）は呼び出し側（usePageSelection /
 *       buildPageAttributeBadges）が持つ。このコンポーネントは itemContent の組み立てだけを
 *       行い、トグルロジック自体は持たない（onToggle をそのまま ViewerAttributeThumbItem へ渡す）。
 *       ラッパ div（gridRef）がスイープの pointer リスナと capture の対象。当たり判定は
 *       `elementFromPoint` なので仮想化で DOM に無いページは通過扱いにならないが、
 *       `pagesBetween` が連番で埋めるため実害はない。`h-full` は VirtuosoGrid の `height:100%`
 *       の解決先を変えないために必要、`select-none` はドラッグ中のテキスト選択を抑止する。
 *       `touchSweep`（「なぞって選択」モード）中は `touch-none` を**ラッパと子孫の両方**に付け、
 *       内側の Virtuoso スクローラごと指のスクロールを止める（仕様。ページ移動は範囲入力・
 *       全選択で補う）。子孫にも当てるのは、touch-action が「触れた要素から最寄りのスクロール
 *       容器まで」の値で決まる仕様のため — スクロール容器より外側のラッパだけでは内側の
 *       スクロールが止まらない（iOS で実測。`[&_*]:touch-none` でサムネとスクローラ自身に当てる）。
 *       `[-webkit-touch-callout:none]` は iOS の画像コールアウト（長押しで出る「イメージを
 *       保存」等）抑止で、モードに関わらず常時付ける（CSS でしか止められない）。
 */
import { useCallback, useRef } from 'react';
import { cn } from '@/lib/utils';
import { ViewerAttributeThumbItem } from './ViewerAttributeThumbItem';
import { ViewerThumbnailVirtuosoGrid, type ThumbSize } from './ViewerThumbnailVirtuosoGrid';
import { useSweepSelection } from '../../../hooks/viewer/useSweepSelection';
import type { PageAttributeBadge } from '../../../utils/pageAttributeBadges';

interface Props {
  contentId: number;
  totalPages: number;
  initialPage: number;
  selected: ReadonlySet<number>;
  badges: ReadonlyMap<number, PageAttributeBadge>;
  onToggle: (page: number) => void;
  onSweep: (pages: readonly number[], selected: boolean) => void;
  thumbFit?: 'cover' | 'contain';
  thumbSize?: ThumbSize;
  /** タッチでもスイープを始める「なぞって選択」モード。既定 false */
  touchSweep?: boolean;
}

export function ViewerAttributeGrid({
  contentId,
  totalPages,
  initialPage,
  selected,
  badges,
  onToggle,
  onSweep,
  thumbFit = 'cover',
  thumbSize = 'md',
  touchSweep = false
}: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  useSweepSelection(gridRef, { selected, onSweep, touchSweep });

  const itemContent = useCallback(
    (page: number) => (
      <ViewerAttributeThumbItem
        page={page}
        contentId={contentId}
        selected={selected.has(page)}
        badge={badges.get(page)}
        thumbFit={thumbFit}
        onToggle={onToggle}
      />
    ),
    [contentId, selected, badges, thumbFit, onToggle]
  );

  return (
    <div
      ref={gridRef}
      // なぞって選択の間は横スワイプでのタブ切り替えを始めない
      data-no-tab-swipe={touchSweep ? '' : undefined}
      className={cn(
        'h-full select-none [-webkit-touch-callout:none]',
        touchSweep && 'touch-none [&_*]:touch-none'
      )}
    >
      <ViewerThumbnailVirtuosoGrid
        totalPages={totalPages}
        initialPage={initialPage}
        thumbSize={thumbSize}
        itemContent={itemContent}
      />
    </div>
  );
}
