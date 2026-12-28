import { Plus } from 'lucide-react';
import { OverlayStage } from './OverlayStage';
import { OverlayLayerRow } from './OverlayLayerRow';
import { OverlayLayerRowCompact } from './OverlayLayerRowCompact';
import { OverlayBulkActions } from './OverlayBulkActions';
import { overlayMutedText } from './overlaySurface';
import type { OverlaySurface } from './overlaySurface';
import { useOverlayState } from '../../contexts/OverlayPlaybackContext';
import { cn } from '../../lib/utils';

interface Props {
  surface?: OverlaySurface;
  /**
   * 詰めた表示（スマホ横画面の浮遊パネル）。ステージ・一括操作の見出し・追加の案内を出さず、
   * 層は 1 行ずつ。一括操作は呼び出し側（タブの並びの右端）が OverlayBulkActions で置く。
   */
  compact?: boolean;
}

function AddHint({ surface }: { surface: OverlaySurface }) {
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-2 border-t border-border px-3 py-2 text-center text-xs',
        overlayMutedText(surface)
      )}
    >
      <Plus className='size-3.5 shrink-0' />
      <span>作品カードの「…」や詳細の再生ボタン横の「重ねて再生」から追加</span>
    </div>
  );
}

/**
 * 重ねている再生の中身（ポップオーバー / SP 下シート / 浮遊パネル共通）。
 * ステージと一括操作は固定で、層の一覧だけがスクロールする（高さは px 固定。回転サーフェスでは vh が使えない）。
 */
export function OverlayLayerList({ surface = 'popover', compact = false }: Props) {
  const { layers } = useOverlayState();

  if (layers.length === 0) {
    return (
      <div>
        <p className={cn('px-4 py-6 text-center text-sm', overlayMutedText(surface))}>
          重ねている再生はありません
        </p>
        {!compact && <AddHint surface={surface} />}
      </div>
    );
  }

  const Row = compact ? OverlayLayerRowCompact : OverlayLayerRow;
  return (
    <div className='flex flex-col'>
      {!compact && (
        <>
          <div className='flex h-9 items-center justify-between px-3'>
            <span className={cn('text-[11px] font-bold tracking-wider', overlayMutedText(surface))}>
              一括操作
            </span>
            <OverlayBulkActions surface={surface} />
          </div>
          <div className='px-4 pt-2'>
            <OverlayStage />
          </div>
        </>
      )}
      <div
        className={cn(
          'flex flex-col gap-0.5 overflow-y-auto',
          compact ? 'max-h-[176px] px-1' : 'max-h-[280px] px-1 pt-2'
        )}
      >
        {layers.map((l) => (
          <Row key={l.id} layer={l} surface={surface} />
        ))}
      </div>
      {!compact && <AddHint surface={surface} />}
    </div>
  );
}
