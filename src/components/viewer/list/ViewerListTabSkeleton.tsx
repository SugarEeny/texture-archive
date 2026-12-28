/**
 * 責務: ギャラリーのタブを横スワイプしている間、隣のタブの位置に描くサムネ格子のスケルトン。
 * 利用元: ViewerListModal（TabDef.preview が無いタブの renderPreview）
 * 依存: なし
 * 注意: 本物のタブ（サムネ）を描くと読み込みが走るため、隣は必ずこの見た目だけの格子にする。
 *       形が違うタブ（目次など）は呼び出し元が TabDef.preview を渡して差し替える。
 */
const CELL_COUNT = 18;

export function ViewerListTabSkeleton() {
  return (
    <div
      aria-hidden='true'
      data-testid='viewer-list-tab-skeleton'
      className='grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3 px-4 pt-4'
    >
      {Array.from({ length: CELL_COUNT }, (_, i) => (
        <div key={i} className='aspect-square animate-pulse rounded-xl bg-muted' />
      ))}
    </div>
  );
}
