/**
 * 責務: SP で「すべてのレイヤー」を出す非モーダルの固定シート。`ViewerLayerTree`（PC のカード）
 *       と同じ内容（見出し・元に戻す・読み込み中/失敗/0件・行の一覧）を、画面下 74% の
 *       固定シートで出す
 * 利用元: ViewerBottomArea（手順18予定。SP かつ mode==='tree' のとき配線）
 * 依存: ViewerLayerTreeRow（`size='sm'` で流用）/ LayerPanelStatus（読み込み中/失敗/0件の共通表示）/
 *       layerTreeRows（flattenLayerRows・defaultOpenIds の共通純関数）/
 *       useBottomSheetDrag（掴んで下スワイプで閉じる）/ usePsdLayerPanel の戻り値（Pick した部分）/
 *       gestureCore の VIEWER_INTERACTIVE_ATTR
 * 注意:
 *   - **既存の `BottomSheet`（Radix Dialog）は使わない**: overlay が z-40 でビューアー（z-[60]）の
 *     背面に出るため。ここは非モーダルの `fixed` 要素を自前で組み、z-[75]（浮遊パネル z-[70] より
 *     前）にする
 *   - **transform を持つ祖先の中に `position:fixed` を置くと、fixed が viewport ではなく
 *     その祖先を基準に配置される**（`docs/lessons.md` 「transform 祖先の中の fixed」）。
 *     ビューアーの回転サーフェス（`orch.rotate.surfaceStyle` が transform を持つ）の**外**
 *     （例: `document.body` へのポータル）に配置する必要がある。配置そのものは手順18の
 *     ワイヤリングで行う — この部品は「transform 祖先の外に置かれる」前提で `fixed` を使う
 *   - `useBottomSheetDrag` は BottomSheet.tsx と同じ使い方（掴み領域に `grabHandlers`、
 *     × ボタンは `requestClose`（アニメーション後に `close` を呼ぶ）、ドラッグで閉じる時も同じ
 *     経路）。`open` はこの部品がマウントされている間 true を渡す想定（再オープン時の
 *     dragY リセットのため hook が要求する）
 *   - ルートに `VIEWER_INTERACTIVE_ATTR` + `pointer-events-auto`、click/dblclick を
 *     stopPropagation（`ViewerLayerStrip` / `ViewerLayerTree` と同じ形）
 *   - 行の寸法差（行38px・子は左42px・サムネ22・目17・文字14）は `ViewerLayerTreeRow` の
 *     `size='sm'` で吸収する（既定 'md' は PC 用のまま変えていない）
 *   - 開閉の平坦化（`flattenLayerRows`/`defaultOpenIds`）と読み込み中/失敗/0件
 *     （`LayerPanelStatus`）は `ViewerLayerTree` と共有する
 */
import { useCallback, useMemo, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerLayerTreeRow } from './ViewerLayerTreeRow';
import { LayerPanelStatus } from './LayerPanelStatus';
import { defaultOpenIds, flattenLayerRows } from './layerTreeRows';
import { useBottomSheetDrag, CLOSE_ANIM_MS } from '../../../hooks/useBottomSheetDrag';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';
import { countLayers, isEffectivelyVisible } from '../../../utils/psdLayerTree';
import {
  FLOATING_MENU_SURFACE,
  FLOATING_ICON,
  FLOATING_HOVER,
  FLOATING_INSET,
  FLOATING_TEXT_MUTED,
  FLOATING_DIVIDER
} from '../floatingMenuStyles';
import type { PsdLayerPanelResult } from '../../../hooks/viewer/usePsdLayerPanel';

const INTERACTIVE_PROPS = { [VIEWER_INTERACTIVE_ATTR]: '' };
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

type PanelSlice = Pick<
  PsdLayerPanelResult,
  'tree' | 'flips' | 'toggle' | 'pendingIds' | 'reset' | 'close'
>;

interface Props extends PanelSlice {
  contentId: number;
  page: number;
  /** マウントされている間 true。再オープン時の drag 状態リセットに使う（useBottomSheetDrag） */
  open: boolean;
}

export function ViewerLayerSheet({
  tree,
  flips,
  toggle,
  pendingIds,
  reset,
  close,
  contentId,
  page,
  open
}: Props) {
  const { contentRef, dragY, dragging, requestClose, grabHandlers } = useBottomSheetDrag(
    open,
    close
  );

  const layers = tree.data?.layers ?? null;
  const stamp = tree.data?.stamp ?? null;

  const [openIds, setOpenIds] = useState<Set<number>>(() => defaultOpenIds(layers));
  const [seededStamp, setSeededStamp] = useState(stamp);
  if (stamp !== seededStamp) {
    setSeededStamp(stamp);
    setOpenIds(defaultOpenIds(layers));
  }

  const toggleOpen = useCallback((id: number) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const rows = useMemo(() => {
    if (!layers) return [];
    return flattenLayerRows(layers, openIds);
  }, [layers, openIds]);

  const showRows = tree.status === 'ready' && layers !== null && layers.length > 0;

  return (
    <div
      {...INTERACTIVE_PROPS}
      onClick={stop}
      onDoubleClick={stop}
      ref={contentRef}
      className={cn(
        FLOATING_MENU_SURFACE,
        'pointer-events-auto fixed inset-x-0 bottom-0 z-[75] flex h-[74vh] flex-col rounded-t-xl shadow-overlay'
      )}
      style={{
        transform: `translateY(${dragY}px)`,
        transition: dragging ? 'none' : `transform ${CLOSE_ANIM_MS}ms ease`
      }}
    >
      <div className='flex shrink-0 touch-none select-none justify-center pt-2' {...grabHandlers}>
        <div className='h-1 w-9 rounded-full bg-black/15 dark:bg-white/20' />
      </div>
      <div className='flex shrink-0 items-center justify-between px-4 py-2.5'>
        <div className='flex min-w-0 items-center gap-2'>
          <span className='truncate text-[15px] font-bold'>すべてのレイヤー</span>
          {layers && (
            <span
              className={cn(
                'shrink-0 rounded-full px-[7px] py-0.5 text-[11px]',
                FLOATING_INSET,
                FLOATING_TEXT_MUTED
              )}
            >
              {countLayers(layers)}
            </span>
          )}
        </div>
        <button
          type='button'
          onClick={requestClose}
          aria-label='すべてのレイヤーを閉じる'
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg',
            FLOATING_HOVER
          )}
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='shrink-0 px-3 pb-2'>
        <button
          type='button'
          onClick={reset}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-[6px] text-xs',
            FLOATING_ICON,
            FLOATING_HOVER
          )}
        >
          <RotateCcw className='size-3.5' />
          元に戻す
        </button>
      </div>
      <div className={cn('shrink-0 border-t', FLOATING_DIVIDER)} />
      {showRows ? (
        <div className='relative min-h-0 flex-1'>
          <div className='no-scrollbar h-full overflow-y-auto pt-1 [mask-image:linear-gradient(to_bottom,black_calc(100%_-_28px),transparent)]'>
            {rows.map(({ node, depth, showDivider }) => (
              <ViewerLayerTreeRow
                key={node.id}
                node={node}
                depth={depth}
                size='sm'
                isOpen={openIds.has(node.id)}
                onToggleOpen={toggleOpen}
                visible={isEffectivelyVisible(node.id, flips, layers ?? [])}
                pending={pendingIds.has(node.id)}
                onToggleVisible={toggle}
                showDivider={showDivider}
                thumb={{
                  contentId,
                  page,
                  stamp: stamp ?? '',
                  columns: tree.data?.thumbs.columns ?? 1
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <LayerPanelStatus
          status={tree.status}
          error={tree.error}
          retry={tree.retry}
          layers={layers}
        />
      )}
    </div>
  );
}
