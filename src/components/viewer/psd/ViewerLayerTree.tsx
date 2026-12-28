/**
 * 責務: 「すべてのレイヤー」カード（PC）。psd ページのレイヤーの木を平坦化して縦一列に並べ、
 *       開閉・可視トグル・チップ表示への切替・元に戻す・閉じるを提供する
 * 利用元: ViewerBottomArea（手順18予定。mode==='tree' のとき extras.above へ配線）
 * 依存: ViewerLayerTreeRow / LayerPanelStatus（読み込み中/失敗/0件の共通表示）/
 *       layerTreeRows（flattenLayerRows・defaultOpenIds の共通純関数）/
 *       usePsdLayerPanel の戻り値（Pick した部分）/ countLayers・isEffectivelyVisible
 *       （utils/psdLayerTree）/ gestureCore の VIEWER_INTERACTIVE_ATTR
 * 注意:
 *   - フォルダの開閉はこの部品のローカル state（`openIds`）。既定は第1階層のグループだけ開く
 *     （キャンバス `OptionC2-*` に合わせる）。`tree.data?.stamp` が変わったら
 *     （＝別ページの木に切り替わったら）**レンダー中に**既定へ作り直す
 *     （`ViewerThumbImage` の `trackedSrc` と同じ「前回レンダーとの比較」パターン。
 *     effect を挟まないので古い開閉状態が一瞬見えることが無い）
 *   - 木は平坦化してから縦一列に描く（`flattenLayerRows`。`ViewerLayerSheet` と共通）。
 *     ネストした再帰 DOM ではなくフラットな配列にするのは、各行に `content-visibility:auto`
 *     を付ける最適化を素直に効かせるため（`.claude/rules/react-performance.md`）
 *   - ルートに `VIEWER_INTERACTIVE_ATTR` + `pointer-events-auto` を付け、click/dblclick を
 *     stopPropagation する（`ViewerLayerStrip` と同じ形）
 *   - 読み込み中 / 失敗 / 0件は `LayerPanelStatus`（`ViewerLayerSheet` と共通）。失敗は
 *     `OptionC-Error` の構造（アイコン・見出し・補足・再試行を縦に並べ中央寄せ）を流用
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { RotateCcw, ChevronUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerLayerTreeRow } from './ViewerLayerTreeRow';
import { LayerPanelStatus } from './LayerPanelStatus';
import { defaultOpenIds, flattenLayerRows } from './layerTreeRows';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';
import { countLayers, isEffectivelyVisible } from '../../../utils/psdLayerTree';
import {
  FLOATING_SURFACE,
  FLOATING_ICON,
  FLOATING_HOVER,
  FLOATING_INSET,
  FLOATING_TEXT_MUTED,
  FLOATING_TEXT_STRONG,
  FLOATING_DIVIDER
} from '../floatingMenuStyles';
import type { PsdLayerPanelResult } from '../../../hooks/viewer/usePsdLayerPanel';

const INTERACTIVE_PROPS = { [VIEWER_INTERACTIVE_ATTR]: '' };
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

type PanelSlice = Pick<
  PsdLayerPanelResult,
  'tree' | 'flips' | 'toggle' | 'pendingIds' | 'reset' | 'close' | 'setMode'
>;

interface Props extends PanelSlice {
  contentId: number;
  page: number;
}

function HeaderButton({
  icon,
  label,
  onClick
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-[6px] text-xs',
        FLOATING_ICON,
        FLOATING_HOVER
      )}
    >
      {icon}
      {label}
    </button>
  );
}

export function ViewerLayerTree({
  tree,
  flips,
  toggle,
  pendingIds,
  reset,
  close,
  setMode,
  contentId,
  page
}: Props) {
  const layers = tree.data?.layers ?? null;

  const [openIds, setOpenIds] = useState<Set<number>>(() => defaultOpenIds(layers));
  const [seededStamp, setSeededStamp] = useState(tree.data?.stamp ?? null);
  const stamp = tree.data?.stamp ?? null;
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
      className={cn(
        FLOATING_SURFACE,
        'pointer-events-auto flex h-[280px] flex-col gap-3 rounded-xl p-4 shadow-overlay'
      )}
    >
      <div className='flex shrink-0 items-center justify-between'>
        <div className='flex items-center gap-2'>
          <span className={cn('text-[15px] font-bold', FLOATING_TEXT_STRONG)}>
            すべてのレイヤー
          </span>
          {layers && (
            <span
              className={cn(
                'rounded-full px-[7px] py-0.5 text-[11px]',
                FLOATING_INSET,
                FLOATING_TEXT_MUTED
              )}
            >
              {countLayers(layers)}
            </span>
          )}
        </div>
        <div className='flex shrink-0 items-center gap-1'>
          <HeaderButton
            icon={<RotateCcw className='size-3.5' />}
            label='元に戻す'
            onClick={reset}
          />
          <HeaderButton
            icon={<ChevronUp className='size-3' />}
            label='チップ表示に戻る'
            onClick={() => setMode('chips')}
          />
          <button
            type='button'
            onClick={close}
            aria-label='すべてのレイヤーを閉じる'
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-lg',
              FLOATING_ICON,
              FLOATING_HOVER
            )}
          >
            <X className='size-3.5' />
          </button>
        </div>
      </div>
      <div className={cn('shrink-0 border-t', FLOATING_DIVIDER)} />
      {showRows ? (
        <div className='relative min-h-0 flex-1'>
          <div className='no-scrollbar h-full overflow-y-auto [mask-image:linear-gradient(to_bottom,black_calc(100%_-_28px),transparent)]'>
            {rows.map(({ node, depth, showDivider }) => (
              <ViewerLayerTreeRow
                key={node.id}
                node={node}
                depth={depth}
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
