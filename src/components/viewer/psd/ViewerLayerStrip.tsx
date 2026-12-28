/**
 * 責務: 下部パネルの `above` スロットに入る、psd ページのレイヤーチップの帯。
 *       木の取得状態（読み込み中 / 失敗 / 0件 / グループなし / 表示）に応じて中身を出し分け、
 *       ピルのトグルと「すべてのレイヤー」（木へ切替）・×（閉じる）を提供する
 * 利用元: ViewerBottomArea（手順18予定。extras.above へ配線）
 * 依存: LayerPill / usePsdLayerPanel の戻り値（Pick した部分）/
 *       buildChipGroups・isEffectivelyVisible（utils/psdLayerTree）/
 *       gestureCore の VIEWER_INTERACTIVE_ATTR / useHorizontalWheelScroll（ピル列の縦ホイール→横スクロール）
 * 注意:
 *   - 帯のルート（1つの div）にだけ `VIEWER_INTERACTIVE_ATTR` + `pointer-events-auto` を付け、
 *     click/dblclick を stopPropagation してビューアーのジェスチャから除外する
 *     （`ViewerPageError` と同じ形）。個々のピル/ボタンには付けない — ルートで既に除外済み
 *     なので、調整レイヤーのピルが `disabled` になってもクリックが親（ページ送り等）へ
 *     抜ける心配が無い（disabled のボタン自体に marker を置くと pointer-events-none で
 *     marker ごと無効化される、という罠を踏まない）
 *   - SP のピル列の右端フェードは背景色に依存しない `mask-image`（`PeopleThumbnailCarousel`
 *     と同じ手法）。SP 判定はコンテナクエリではなく `max-sm:`（帯は `ViewerFloatingPanel` の
 *     `@container` の外＝above スロットにあるため、`@max-md` 等は効かない）
 *   - 失敗状態はキャンバス `OptionC-Error`（すべてのレイヤーカードの中の表示）の文言・要素
 *     （見出し・補足・再試行）を流用しつつ、帯自体は他の状態と同じ 1 行の枠のまま収める
 *     （キャンバスには帯サイズでの失敗状態の絵が無いため、既存部品の流用で作る＝
 *     `psd_frontend_plan.md` D12 の取り決めに沿う）
 *   - ピル列（`overflow-x-auto` の div）は `useHorizontalWheelScroll` で縦ホイール
 *     （`deltaY`）・トラックパッド横スクロール（`deltaX`）の両方を `scrollLeft` に変える。
 *     はみ出していない（`scrollWidth<=clientWidth`）ときも `scrollLeft` は動かさないが、
 *     ページ送り（`useViewerWheel`）へは渡さない（帯の上では常にこの中で完結させる。
 *     詳細な理由は `useHorizontalWheelScroll.ts` の JSDoc 参照）
 */
import { useMemo, useRef, type ReactNode } from 'react';
import { FolderTree, ChevronDown, X, TriangleAlert, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { LayerPill } from './LayerPill';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';
import { useHorizontalWheelScroll } from '../../../hooks/viewer/useHorizontalWheelScroll';
import { buildChipGroups, isEffectivelyVisible } from '../../../utils/psdLayerTree';
import {
  FLOATING_SURFACE,
  FLOATING_ICON,
  FLOATING_HOVER,
  FLOATING_TEXT_MUTED,
  FLOATING_TEXT_STRONG
} from '../floatingMenuStyles';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';
import type { PsdLayerPanelResult } from '../../../hooks/viewer/usePsdLayerPanel';

const INTERACTIVE_PROPS = { [VIEWER_INTERACTIVE_ATTR]: '' };
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

type Props = Pick<
  PsdLayerPanelResult,
  'tree' | 'flips' | 'toggle' | 'pendingIds' | 'close' | 'setMode'
>;

function Message({ icon, text }: { icon?: ReactNode; text: string }) {
  return (
    <div className={cn('flex min-w-0 flex-1 items-center gap-2 text-xs', FLOATING_TEXT_MUTED)}>
      {icon}
      {text}
    </div>
  );
}

function ErrorMessage({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <div className='flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1'>
      <TriangleAlert className='size-3.5 shrink-0 text-destructive' />
      <span className={cn('text-xs font-semibold', FLOATING_TEXT_STRONG)}>
        このファイルのレイヤーを読み込めませんでした
      </span>
      <span className={cn('text-xs', FLOATING_TEXT_MUTED)}>
        {message ?? 'ファイルが壊れているか、対応していない形式です'}
      </span>
      <button
        type='button'
        onClick={onRetry}
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 py-1 text-xs dark:border-white/[0.08]',
          FLOATING_ICON,
          FLOATING_HOVER
        )}
      >
        <RotateCcw className='size-3.5' />
        再試行
      </button>
    </div>
  );
}

function TreeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-label='すべてのレイヤー'
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-[5px] text-xs',
        'max-sm:size-8 max-sm:justify-center max-sm:gap-0 max-sm:p-0',
        FLOATING_ICON,
        FLOATING_HOVER
      )}
    >
      <FolderTree className='size-3.5' />
      <span className='max-sm:hidden'>すべてのレイヤー</span>
      <ChevronDown className='size-3 max-sm:hidden' />
    </button>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-label='レイヤーの帯を閉じる'
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-lg max-sm:h-8 max-sm:w-6',
        FLOATING_ICON,
        FLOATING_HOVER
      )}
    >
      <X className='size-3.5' />
    </button>
  );
}

export function ViewerLayerStrip({ tree, flips, toggle, pendingIds, close, setMode }: Props) {
  const layers = tree.data?.layers ?? null;
  const chipGroups = useMemo(() => (layers ? buildChipGroups(layers) : []), [layers]);
  const showTreeButton = tree.status === 'ready' && layers !== null && layers.length > 0;
  const scrollRef = useRef<HTMLDivElement>(null);
  useHorizontalWheelScroll(scrollRef);

  let body: ReactNode;
  if (tree.status === 'error') {
    body = <ErrorMessage message={tree.error} onRetry={tree.retry} />;
  } else if (tree.status === 'idle' || tree.status === 'loading' || layers === null) {
    body = <Message icon={<BrandSpinner size={14} />} text='レイヤーを読み込んでいます' />;
  } else if (layers.length === 0) {
    body = <Message text='レイヤーがありません' />;
  } else if (chipGroups.length === 0) {
    body = null; // チップにできない → 「すべてのレイヤー」だけで木へ誘導する
  } else {
    body = (
      <div
        ref={scrollRef}
        className={cn(
          'no-scrollbar relative min-w-0 flex-1 overflow-x-auto',
          'max-sm:[mask-image:linear-gradient(to_right,black_calc(100%_-_22px),transparent)]'
        )}
      >
        <div className='flex w-max items-center gap-4'>
          {chipGroups.map(({ group, chips }) => {
            const parentVisible = isEffectivelyVisible(group.id, flips, layers);
            return (
              <div key={group.id} className='flex shrink-0 items-center gap-1.5'>
                <span
                  className={cn(
                    'shrink-0 text-[11px] leading-[14px] font-medium',
                    FLOATING_TEXT_MUTED
                  )}
                >
                  {group.name}
                </span>
                {chips.map((chip: PsdLayerNodeDto) => (
                  <LayerPill
                    key={chip.id}
                    id={chip.id}
                    label={chip.name}
                    visible={isEffectivelyVisible(chip.id, flips, layers)}
                    parentVisible={parentVisible}
                    pending={pendingIds.has(chip.id)}
                    disabled={!chip.renderable}
                    onToggle={toggle}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      {...INTERACTIVE_PROPS}
      onClick={stop}
      onDoubleClick={stop}
      className={cn(
        FLOATING_SURFACE,
        'pointer-events-auto flex items-center gap-2 rounded-xl px-3 py-2 shadow-overlay'
      )}
    >
      {body}
      {showTreeButton && <TreeButton onClick={() => setMode('tree')} />}
      <CloseButton onClick={close} />
    </div>
  );
}
