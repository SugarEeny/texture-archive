import { useMemo } from 'react';
import type { ContentListWidget as ContentListWidgetConfig } from '../../../../types/dashboard';

type Display = ContentListWidgetConfig['display'];

/**
 * 作品リストウィジェットの取得中プレースホルダー。
 *
 * 1本の帯で済ませず表示形式ごとに骨格を組むのは、本描画（ContentCard / ContentRow /
 * ContentTile）に切り替わった瞬間に高さが跳ねないようにするため。各ブロックの寸法は
 * 対応する実項目のクラスをそのまま写している（カード: aspect-video + p-3 の3段、
 * 行: p-3 + size-28、タイル: aspect-square + mt-1 のタイトル1行）。
 *
 * グリッド枠は呼び出し側（ContentListWidget）が持つ。ここは項目だけを返す。
 */

/** 塗りは SectionSkeleton と同じ `bg-muted` + `animate-pulse` に統一する */
const FILL = 'animate-pulse rounded bg-muted';

function CardSkeleton() {
  return (
    <div
      data-testid='widget-skeleton-item'
      aria-hidden='true'
      className='overflow-hidden rounded-xl bg-card'
    >
      <div className={`aspect-video w-full ${FILL} rounded-none`} />
      <div className='flex flex-col gap-1 p-3'>
        <div className={`h-5 w-3/4 ${FILL}`} />
        <div className={`h-[1.1rem] w-1/2 ${FILL}`} />
        <div className={`h-5.5 w-full ${FILL}`} />
        <div className={`h-5.5 w-2/3 ${FILL}`} />
      </div>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div
      data-testid='widget-skeleton-item'
      aria-hidden='true'
      className='flex items-stretch gap-3 border-b border-border/70 p-3'
    >
      <div className={`size-28 shrink-0 ${FILL} rounded-xl`} />
      <div className='flex flex-1 flex-col gap-1'>
        <div className={`h-5.5 w-20 ${FILL}`} />
        <div className={`h-5 w-3/4 ${FILL}`} />
        <div className={`h-[1.1rem] w-1/2 ${FILL}`} />
      </div>
    </div>
  );
}

function TileSkeleton({ showTitle }: { showTitle: boolean }) {
  return (
    <div data-testid='widget-skeleton-item' aria-hidden='true' className='flex flex-col'>
      <div className={`aspect-square w-full ${FILL} ta-tile-radius`} />
      {showTitle && <div className={`mt-1 h-4 w-3/4 ${FILL}`} />}
    </div>
  );
}

interface Props {
  display: Display;
  /** ウィジェットの表示件数。枠より多く並べても見えないだけなので上限を切る */
  count: number;
  showTitle: boolean;
}

export function ContentListWidgetSkeleton({ display, count, showTitle }: Props) {
  const placeholders = useMemo(
    () => Array.from({ length: Math.min(count, 12) }, (_, i) => i),
    [count]
  );

  return (
    <>
      {placeholders.map((i) => {
        if (display === 'row') return <RowSkeleton key={i} />;
        if (display === 'tile') return <TileSkeleton key={i} showTitle={showTitle} />;
        return <CardSkeleton key={i} />;
      })}
    </>
  );
}
